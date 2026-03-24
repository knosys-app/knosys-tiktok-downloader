export type PostType = 'video' | 'slideshow'

export interface TikTokDownload {
  id: string
  url: string
  title: string
  author: string
  authorNickname: string
  duration: number
  viewCount: number
  likeCount: number
  commentCount: number
  shareCount: number
  collectCount: number
  uploadDate: string
  downloadedAt: string
  filePath?: string
  thumbnailPath: string
  fileSize: number
  resolution: string
  postType?: PostType
  imageCount?: number
  musicTitle?: string
  musicAuthor?: string
  status: 'downloading' | 'completed' | 'failed' | 'cancelled'
  error?: string
}

export interface TikTokSettings {
  quality: 'best' | '720p' | '480p'
  downloadThumbnails: boolean
}

export interface TikTokVideoInfo {
  id: string
  url: string
  title: string
  author: string
  authorId: string
  authorNickname: string
  duration: number
  uploadDate: string
  viewCount: number
  likeCount: number
  commentCount: number
  shareCount: number
  collectCount: number
  thumbnailUrl: string
  postType?: PostType
  videoUrls: string[]
  imageUrls?: string[]
  musicTitle?: string
  musicAuthor?: string
  resolution?: string
}

export interface DownloadProgress {
  downloadId: string
  status: string
  downloadedBytes: number
  totalBytes: number
  percentage: number
  speed: number
  eta: number
  error?: string
}

export const DEFAULT_SETTINGS: TikTokSettings = {
  quality: 'best',
  downloadThumbnails: true,
}
