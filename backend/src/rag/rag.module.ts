import { Module } from '@nestjs/common';
import { DbModule } from '../db/db.module';
import { PolicyRetrieverService } from './policy-retriever.service';

@Module({
  imports: [DbModule],
  providers: [PolicyRetrieverService],
  exports: [PolicyRetrieverService],
})
export class RagModule {}
