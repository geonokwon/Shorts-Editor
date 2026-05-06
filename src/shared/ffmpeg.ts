export interface FfmpegProgress {
  percent: number;
  timemark?: string;
}

export type ProgressCallback = (progress: FfmpegProgress) => void;

export interface FfmpegOptions {
  onProgress?: ProgressCallback;
}

export interface CutOptions extends FfmpegOptions {
  precise?: boolean;
}
