import { Injectable } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { DbService } from '../db/db.service';

export interface RetrievedPolicyChunk {
  chunkId: string;
  docName: string;
  sectionTitle: string;
  content: string;
  metadata: Record<string, unknown>;
  similarity: number;
}

interface PolicyChunkRow {
  chunk_id: string;
  doc_name: string;
  section_title: string;
  content: string;
  metadata: Record<string, unknown> | null;
  similarity: number;
}

@Injectable()
export class PolicyRetrieverService {
  private readonly ai: GoogleGenAI;
  private readonly embeddingModel: string;
  private readonly outputDimensionality: number;

  constructor(private readonly db: DbService) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is missing');
    }

    this.ai = new GoogleGenAI({ apiKey });
    this.embeddingModel =
      process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001';
    this.outputDimensionality = Number(
      process.env.GEMINI_EMBEDDING_DIMENSIONS ?? '768',
    );
  }

  private normalizeVector(values: number[]): number[] {
    const norm = Math.sqrt(values.reduce((sum, v) => sum + v * v, 0));
    if (norm === 0) return values;
    return values.map((v) => v / norm);
  }

  async embedQuery(query: string): Promise<number[]> {
    const response = await this.ai.models.embedContent({
      model: this.embeddingModel,
      contents: query,
      config: {
        outputDimensionality: this.outputDimensionality,
      },
    });

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new Error('Failed to generate query embedding from Gemini');
    }

    return this.normalizeVector(values);
  }

  async retrieveRelevantChunks(
    query: string,
    options?: { topK?: number; minSimilarity?: number },
  ): Promise<RetrievedPolicyChunk[]> {
    const topK = options?.topK ?? 4;
    const minSimilarity = options?.minSimilarity ?? 0.35;

    const queryVector = await this.embedQuery(query);
    const vectorLiteral = `[${queryVector.join(',')}]`;

    const result = await this.db.query<PolicyChunkRow>(
      `SELECT
         chunk_id,
         doc_name,
         section_title,
         content,
         metadata,
         1 - (embedding <=> $1::vector) AS similarity
       FROM policy_chunks
       WHERE embedding IS NOT NULL
         AND (1 - (embedding <=> $1::vector)) >= $2
       ORDER BY embedding <=> $1::vector ASC
       LIMIT $3`,
      [vectorLiteral, minSimilarity, topK],
    );

    return result.rows.map((row) => ({
      chunkId: row.chunk_id,
      docName: row.doc_name,
      sectionTitle: row.section_title,
      content: row.content,
      metadata: row.metadata ?? {},
      similarity: Number(row.similarity),
    }));
  }
}
