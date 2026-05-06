export interface IpcResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface PingResult {
  message: string;
  timestamp: number;
}

export interface ElectronApi {
  app: {
    ping: () => Promise<IpcResponse<PingResult>>;
  };
}
