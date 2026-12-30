/** All timeline positions use integer output frames at 30 fps. Media offsets are seconds. */
export interface Clip {
  id?: string;
  at: number;
  len: number;
  fadeIn?: number;
  fadeOut?: number;
}
export interface Positioned extends Clip {
  x?: number;
  y?: number;
  x2?: number;
  y2?: number;
  angle?: number;
  pan?: boolean;
  opacity?: number;
}
export type TextClip = Positioned & {
  text: string;
  size?: number;
  color?: string;
  style?: 'plain' | 'plate' | 'tag' | 'ticket' | 'film' | 'studio' | 'serif' | 'bubble' | 'reply' | 'big';
  animation?: 'none' | 'rise' | 'pop' | 'track' | 'ink';
};
export type VideoClip = Positioned & {
  src: string;
  offset?: number;
  rate?: number;
  w?: number;
  h?: number;
  scale?: number;
  dx?: number;
  dy?: number;
  mask?: 'rect' | 'round' | 'circle';
  outline?: number;
  fit?: 'cover' | 'contain' | 'frame';
  look?: 'natural' | 'warmth' | 'dusk' | 'cool' | 'print';
  strength?: number;
  motion?: 'hold' | 'push' | 'pull';
  transition?: 'cut' | 'dissolve' | 'slide' | 'iris' | 'diagonal' | 'lift' | 'shutters' | 'flare';
  joinFrames?: number;
};
export type AudioClip = Clip & {
  src: string;
  offset?: number;
  volume?: number;
  loop?: boolean;
  follow?: boolean;
  adapt?: boolean;
};
export type Track = {
  id?: string;
  name?: string;
  locked?: boolean;
  muted?: boolean;
} & (
  | { type: 'text'; clips: TextClip[] }
  | { type: 'video'; clips: VideoClip[] }
  | { type: 'audio'; clips: AudioClip[] }
);
export interface Recipe {
  version: 1;
  title?: string;
  media: Record<string, string>;
  tracks: Track[];
}
export interface Project {
  schema: 'cutrift.project/1';
  timeline: unknown;
  files: Record<string, string>;
}
export interface OutputOptions {
  project?: string;
  srt?: string;
}
export interface DirectorOptions extends OutputOptions {
  sendToCodex: true;
  brief: string;
  seconds?: number;
  sound?: string;
  sampled?: boolean;
}
export interface Usage {
  input: number;
  output: number;
  cached: number | null;
}
export interface Review {
  mode: 'sampled' | 'full';
  verdict: 'approve' | 'hold';
  finding: string;
  versions: number;
  usage: Usage | null;
  calls: {
    stage: 'compose' | 'revise' | 'verify' | 'final';
    ms: number;
    usage?: Usage | null;
    coverage?: unknown;
  }[];
}
export interface RenderResult {
  frames: number;
  fps: 30;
  seconds: number;
  width: 1080;
  height: 1920;
  bytes: number;
  encoding?: string;
  elapsedMs: number;
  warnings: string[];
  files: { film: string; project?: string; srt?: string };
  review?: Review;
}
export function render(
  input: string | Recipe | Project,
  output: string,
  options?: OutputOptions & { baseDir?: string },
): Promise<RenderResult>;
export function direct(
  files: string[],
  output: string,
  options: DirectorOptions,
): Promise<RenderResult & { review: Review }>;
export function buildOffline(filename?: string): string;
export function doctor(): {
  node: string;
  chrome: boolean;
  codexCLI: boolean;
  blender: boolean;
  python: boolean;
  ffmpeg: boolean;
  ffprobe: boolean;
  fullSequenceDecoding: boolean;
  audioIndex: boolean;
  localASR: boolean;
};
export function start(options?: { port?: number; quiet?: boolean; offline?: boolean }): Promise<{
  origin: string;
  /** Includes a temporary secret for the current user. Don't publish. */
  url: string;
  shut: () => void;
}>;
