import { resolve } from 'node:path';
import { readdir, readFile } from 'node:fs/promises';
import { config } from 'dotenv';
import { Pool } from 'pg';
import { GoogleGenAI } from '@google/genai';

config({ path: resolve(process.cwd(), '.env') });

interface PolicyChunk {
  docName: string;
  sectionTitle: string;
  content: string;
  metadata: Record<string, unknown>;
}

function normalizeVector(values: number[]): number[] {
  const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0));
  if (norm === 0) return values;
  return values.map((v) => v / norm);
}

function splitMarkdownIntoChunks(
  docName: string,
  markdown: string,
): PolicyChunk[] {
  const lines = markdown.split(/\r?\n/);
  const chunks: PolicyChunk[] = [];

  let currentSection = 'Overview';
  let buffer: string[] = [];
  let chunkIndex = 0;

  const flush = () => {
    const text = buffer.join('\n').trim();
    if (!text) return;
    chunks.push({
      docName,
      sectionTitle: currentSection,
      content: text,
      metadata: {
        source: docName,
        section: currentSection,
        chunkIndex,
      },
    });
    chunkIndex += 1;
    buffer = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flush();
      currentSection = headingMatch[1].trim();
    } else {
      buffer.push(line);
    }
  }

  flush();
  return chunks;
}

async function run() {
  const databaseUrl = process.env.DATABASE_URL;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is missing in backend/.env');
  }
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing in backend/.env');
  }

  const embeddingModel =
    process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001';
  const targetDimensions = Number(
    process.env.GEMINI_EMBEDDING_DIMENSIONS ?? '768',
  );

  const policiesDir = resolve(process.cwd(), '..', 'policies');
  const files = (await readdir(policiesDir))
    .filter((f) => f.endsWith('.md'))
    .sort();

  if (files.length === 0) {
    throw new Error(`No .md policy files found in ${policiesDir}`);
  }

  const ai = new GoogleGenAI({ apiKey });
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
  });

  try {
    let totalInserted = 0;

    for (const fileName of files) {
      const fullPath = resolve(policiesDir, fileName);
      const rawContent = await readFile(fullPath, 'utf8');
      const chunks = splitMarkdownIntoChunks(fileName, rawContent);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM policy_chunks WHERE doc_name = $1', [
          fileName,
        ]);

        for (const chunk of chunks) {
          const response = await ai.models.embedContent({
            model: embeddingModel,
            contents: `${chunk.docName} — ${chunk.sectionTitle}\n\n${chunk.content}`,
            config: {
              outputDimensionality: targetDimensions,
            },
          });

          const rawValues = response.embeddings?.[0]?.values;
          if (!rawValues || rawValues.length === 0) {
            throw new Error(
              `Empty embedding returned for ${fileName} [${chunk.sectionTitle}]`,
            );
          }

          const vector = normalizeVector(rawValues);
          const vectorLiteral = `[${vector.join(',')}]`;

          await client.query(
            `INSERT INTO policy_chunks (doc_name, section_title, content, metadata, embedding)
             VALUES ($1, $2, $3, $4::jsonb, $5::vector)`,
            [
              chunk.docName,
              chunk.sectionTitle,
              chunk.content,
              JSON.stringify(chunk.metadata),
              vectorLiteral,
            ],
          );

          totalInserted += 1;
        }

        await client.query('COMMIT');
        console.log(`Ingested ${chunks.length} chunks from ${fileName}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    console.log(`Done. Total policy chunks inserted: ${totalInserted}`);
  } finally {
    await pool.end();
  }
}

run().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
