// intent: Local type shim for the installed HeyGen streaming avatar package
// status: done
// confidence: high

declare module "@heygen/streaming-avatar" {
  export enum AvatarQuality {
    Low = "low",
    Medium = "medium",
    High = "high",
  }

  export enum StreamingEvents {
    STREAM_READY = "stream_ready",
    STREAM_DISCONNECTED = "stream_disconnected",
  }

  export type StartAvatarResponse = Record<string, unknown>;

  export default class StreamingAvatar {
    mediaStream?: MediaStream;

    constructor(options: { token: string });

    on(event: StreamingEvents, callback: (...args: unknown[]) => void): void;

    newSession(options: {
      quality: AvatarQuality;
      avatarName: string;
    }): Promise<StartAvatarResponse>;

    stopAvatar(): Promise<void>;
  }
}
