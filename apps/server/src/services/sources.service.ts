import type { SourcesRepo } from "../repositories/sources.repo";

export class SourcesService {
  constructor(private sourcesRepo: SourcesRepo) {}

  async getByUserId(userId: string) {
    return this.sourcesRepo.findByUserId(userId);
  }

  async getById(userId: string, sourceId: string) {
    const source = await this.sourcesRepo.findById(sourceId);
    if (!source || source.userId !== userId) {
      throw new Error("Source not found");
    }
    return source;
  }

  async create(
    userId: string,
    data: {
      providerId: string;
      name?: string;
      accessToken?: string;
      refreshToken?: string;
      tokenExpiresAt?: Date;
    },
  ) {
    return this.sourcesRepo.create({ userId, ...data });
  }

  async updateTokens(
    userId: string,
    sourceId: string,
    data: {
      accessToken: string;
      refreshToken?: string;
      tokenExpiresAt?: Date;
    },
  ) {
    await this.getById(userId, sourceId);
    await this.sourcesRepo.updateTokens(sourceId, data);
  }

  async delete(userId: string, sourceId: string) {
    await this.getById(userId, sourceId);
    await this.sourcesRepo.softDelete(sourceId);
  }
}
