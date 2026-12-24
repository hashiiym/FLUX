export interface CloudBuildQuotaStatus {
  available: boolean;
  blockedReason: string | null;
  cloudCompileEnabled: boolean;
  sandboxCredentialsReady: boolean;
  userTodayCount: number;
  userDailyLimit: number;
  userMonthCount: number;
  userMonthlyLimit: number;
  globalActiveCount: number;
  maxConcurrentGlobal: number;
  globalCpuMsMonth: number;
  globalCpuMsLimit: number;
  globalEgressBytesMonth: number;
  globalEgressBytesLimit: number;
  globalBuildsMonth: number;
}

export interface CompiledFlashSegment {
  name: string;
  address: number;
  addressHex: string;
  bytes: number;
  sha256: string;
  dataBase64: string;
}

export const CLOUD_BUILD_LIMIT_REACHED_MESSAGE =
  "Cloud build limit reached. You can still flash a compiled firmware file.";
