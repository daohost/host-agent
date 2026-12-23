import { sleepMs } from 'src/utils/sleep';
import { TwitterApiProvider } from '../provider';
import { UserInfo } from '../types/user-info';

type SorsaProfile = {
  id: string;
  username: string;
  followers_count: number;
};

export class TwitterApi implements TwitterApiProvider {
  private readonly baseUrl = 'https://api.sorsa.io/v3/info';
  private readonly apiKey: string;

  private readonly maxRetries = 3;
  private readonly baseRetryDelayMs = 5000;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async getUserInfo(username: string): Promise<UserInfo> {
    const handle = username.trim().replace(/^@/, '');
    if (!this.apiKey || !handle) {
      throw new Error('Missing Sorsa API key or X username');
    }

    const url = new URL(this.baseUrl);
    url.searchParams.set('username', handle);
    const profile = await this.fetchWithRetry<SorsaProfile>(url.toString());
    if (
      typeof profile?.id !== 'string' ||
      !profile.id ||
      typeof profile.username !== 'string' ||
      !profile.username ||
      !Number.isSafeInteger(profile.followers_count) ||
      profile.followers_count < 0
    ) {
      throw new Error('Invalid X profile response');
    }

    return {
      followers: profile.followers_count,
      id: profile.id,
      type: 'user',
      userName: profile.username,
      url: `https://x.com/${profile.username}`,
    };
  }

  private async fetchWithRetry<T>(url: string, attempt = 0): Promise<T> {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        ApiKey: this.apiKey,
        Accept: 'application/json',
      },
    });

    if (response.status === 429) {
      if (attempt >= this.maxRetries) {
        throw new Error('Sorsa API rate limit exceeded (429)');
      }

      const retryAfterHeader = response.headers.get('retry-after');
      const retryAfterMs = retryAfterHeader
        ? Number(retryAfterHeader) * 1000
        : this.getBackoffDelay(attempt);

      await sleepMs(retryAfterMs);

      return this.fetchWithRetry<T>(url, attempt + 1);
    }

    if (!response.ok) {
      throw new Error(`Sorsa API error: ${response.status}`);
    }

    return response.json() as Promise<T>;
  }

  private getBackoffDelay(attempt: number): number {
    return this.baseRetryDelayMs * Math.pow(2, attempt);
  }
}
