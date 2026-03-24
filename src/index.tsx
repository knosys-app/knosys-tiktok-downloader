/**
 * Knosys TikTok Downloader Plugin
 *
 * Download TikTok videos with metadata for your knowledge base.
 */

import type { TikTokDownload, TikTokSettings, DownloadProgress } from './types'
import { DEFAULT_SETTINGS } from './types'
import { createUseDownloads } from './hooks/useDownloads'
import { createUseDownloadProgress } from './hooks/useDownloadProgress'
import { createUseVideoInfo } from './hooks/useVideoInfo'

// Plugin types
interface PluginAPI {
  pluginId: string
  permissions: string[]
  hasPermission: (permission: string) => boolean
  storage: {
    get: <T>(key: string) => Promise<T | null>
    set: <T>(key: string, value: T) => Promise<void>
    delete: (key: string) => Promise<void>
    clear: () => Promise<void>
    keys: () => Promise<string[]>
  }
  core: {
    getLocations: () => Promise<Array<any>>
    getVaultPath: () => Promise<string>
  }
  ui: {
    registerRoute: (route: any) => void
    registerSidebarItem: (item: any) => void
    registerWidget: (widget: any) => void
    registerSettingsPanel: (panel: any) => void
    showToast: (message: string, type?: string) => void
  }
}

interface SharedDependencies {
  React: typeof import('react')
  Button: any
  Card: any
  CardContent: any
  CardHeader: any
  CardTitle: any
  Input: any
  Label: any
  Select: any
  SelectContent: any
  SelectItem: any
  SelectTrigger: any
  SelectValue: any
  Skeleton: any
  useAppData: () => any
  useNavigate: () => any
  useState: typeof import('react').useState
  useEffect: typeof import('react').useEffect
  useCallback: typeof import('react').useCallback
  useMemo: typeof import('react').useMemo
  cn: (...args: any[]) => string
  lucideIcons: Record<string, any>
  useSecondarySidebar?: () => any
}

// Globals
let shared: SharedDependencies
let api: PluginAPI

// TikTok Logo SVG Icon component
function TikTokIcon() {
  return shared.React.createElement('svg', {
    xmlns: 'http://www.w3.org/2000/svg',
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'currentColor',
    className: 'w-4 h-4',
  },
    shared.React.createElement('path', {
      d: 'M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.75a8.18 8.18 0 0 0 4.76 1.52V6.84a4.84 4.84 0 0 1-1-.15z',
    }),
  )
}
let useDownloads: ReturnType<typeof createUseDownloads>
let useDownloadProgress: ReturnType<typeof createUseDownloadProgress>
let useVideoInfo: ReturnType<typeof createUseVideoInfo>

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TIKTOK_URL_REGEX = /^https?:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\/.+/i

function formatDuration(seconds: number): string {
  if (!seconds) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`
  return String(num)
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

function formatSpeed(bytesPerSecond: number): string {
  return `${formatBytes(bytesPerSecond)}/s`
}

function formatDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

// ---------------------------------------------------------------------------
// EmptyState Component
// ---------------------------------------------------------------------------

function EmptyState() {
  const { React, lucideIcons } = shared
  const DownloadIcon = lucideIcons['Download']
  const LinkIcon = lucideIcons['Link']

  return React.createElement('div', {
    className: 'flex flex-col items-center justify-center py-16 px-4 text-center',
  },
    DownloadIcon && React.createElement(DownloadIcon, {
      className: 'w-16 h-16 text-muted-foreground/40 mb-4',
    }),
    React.createElement('h3', {
      className: 'text-lg font-medium text-foreground mb-2',
    }, 'No Downloads Yet'),
    React.createElement('p', {
      className: 'text-sm text-muted-foreground max-w-sm mb-6',
    }, 'Paste a TikTok video URL above to download it. Videos are saved to your vault with all their metadata.'),
    React.createElement('div', {
      className: 'flex items-center gap-2 text-xs text-muted-foreground bg-muted/50 rounded-lg px-4 py-3',
    },
      LinkIcon && React.createElement(LinkIcon, { className: 'w-4 h-4 flex-shrink-0' }),
      React.createElement('span', null, 'Supports tiktok.com, vm.tiktok.com, and vt.tiktok.com links'),
    ),
  )
}

// ---------------------------------------------------------------------------
// DownloadForm Component
// ---------------------------------------------------------------------------

function DownloadForm({ onDownloadStarted }: { onDownloadStarted: (download: TikTokDownload) => void }) {
  const { React, Button, Input, Card, CardContent, lucideIcons, cn } = shared
  const { useState, useCallback } = React
  const { videoInfo, loading: infoLoading, error: infoError, fetchInfo, clear } = useVideoInfo()

  const [url, setUrl] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  const SearchIcon = lucideIcons['Search']
  const DownloadIcon = lucideIcons['Download']
  const XIcon = lucideIcons['X']
  const LoaderIcon = lucideIcons['Loader2']
  const EyeIcon = lucideIcons['Eye']
  const HeartIcon = lucideIcons['Heart']
  const MessageCircleIcon = lucideIcons['MessageCircle']
  const ShareIcon = lucideIcons['Share2']
  const MusicIcon = lucideIcons['Music']
  const ClockIcon = lucideIcons['Clock']
  const AlertCircleIcon = lucideIcons['AlertCircle']

  const handleUrlChange = useCallback((e: any) => {
    const value = e.target.value
    setUrl(value)
    setDownloadError(null)

    if (TIKTOK_URL_REGEX.test(value.trim())) {
      fetchInfo(value.trim())
    } else {
      clear()
    }
  }, [fetchInfo, clear])

  const handlePaste = useCallback((e: any) => {
    const pastedText = e.clipboardData?.getData('text') || ''
    if (TIKTOK_URL_REGEX.test(pastedText.trim())) {
      // Let the onChange handle it
    }
  }, [])

  const handleClear = useCallback(() => {
    setUrl('')
    setDownloadError(null)
    clear()
  }, [clear])

  const handleDownload = useCallback(async () => {
    if (!videoInfo) return
    setDownloading(true)
    setDownloadError(null)

    try {
      const settings = await api.storage.get<TikTokSettings>('settings') || DEFAULT_SETTINGS
      const result = await window.electronAPI?.tiktokDownloadVideo(url.trim(), {
        downloadThumbnail: settings.downloadThumbnails,
      })

      if (result?.success && result.data) {
        onDownloadStarted(result.data as TikTokDownload)
        setUrl('')
        clear()
        api.ui.showToast('Video downloaded successfully', 'success')
      } else {
        setDownloadError(result?.error || 'Download failed')
      }
    } catch (err: any) {
      setDownloadError(err.message || 'Download failed')
    } finally {
      setDownloading(false)
    }
  }, [videoInfo, url, onDownloadStarted, clear])

  const error = infoError || downloadError

  return React.createElement('div', { className: 'space-y-3' },
    // URL Input
    React.createElement('div', { className: 'flex gap-2' },
      React.createElement('div', { className: 'relative flex-1' },
        SearchIcon && React.createElement(SearchIcon, {
          className: 'absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none',
        }),
        React.createElement(Input, {
          type: 'text',
          placeholder: 'Paste a TikTok video URL...',
          value: url,
          onChange: handleUrlChange,
          onPaste: handlePaste,
          style: { paddingLeft: '2.25rem' },
          className: 'pr-10',
          disabled: downloading,
        }),
        url && React.createElement('button', {
          onClick: handleClear,
          className: 'absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground',
        },
          XIcon && React.createElement(XIcon, { className: 'w-4 h-4' }),
        ),
      ),
      React.createElement(Button, {
        onClick: handleDownload,
        disabled: !videoInfo || downloading || infoLoading,
        size: 'default',
      },
        downloading
          ? React.createElement(React.Fragment, null,
              LoaderIcon && React.createElement(LoaderIcon, { className: 'w-4 h-4 mr-2 animate-spin' }),
              'Downloading...',
            )
          : React.createElement(React.Fragment, null,
              DownloadIcon && React.createElement(DownloadIcon, { className: 'w-4 h-4 mr-2' }),
              'Download',
            ),
      ),
    ),

    // Error
    error && React.createElement('div', {
      className: 'flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2',
    },
      AlertCircleIcon && React.createElement(AlertCircleIcon, { className: 'w-4 h-4 flex-shrink-0' }),
      React.createElement('span', null, error),
    ),

    // Loading state
    infoLoading && React.createElement('div', {
      className: 'flex items-center gap-2 text-sm text-muted-foreground px-1',
    },
      LoaderIcon && React.createElement(LoaderIcon, { className: 'w-4 h-4 animate-spin' }),
      React.createElement('span', null, 'Fetching video info...'),
    ),

    // Preview Card
    videoInfo && !infoLoading && React.createElement(Card, { className: 'overflow-hidden' },
      React.createElement(CardContent, { className: 'p-4' },
        React.createElement('div', { className: 'flex gap-4' },
          // Thumbnail
          videoInfo.thumbnailUrl && React.createElement('div', {
            className: 'relative flex-shrink-0 w-24 h-32 rounded-md overflow-hidden bg-muted',
          },
            React.createElement('img', {
              src: videoInfo.thumbnailUrl,
              alt: 'Thumbnail',
              className: 'w-full h-full object-cover',
            }),
            React.createElement('div', {
              className: 'absolute bottom-1 right-1 bg-black/70 text-white text-xs px-1.5 py-0.5 rounded',
            }, videoInfo.postType === 'slideshow'
              ? `${videoInfo.imageUrls?.length || 0} images`
              : formatDuration(videoInfo.duration)),
          ),
          // Info
          React.createElement('div', { className: 'flex-1 min-w-0 space-y-2' },
            React.createElement('p', {
              className: 'text-sm font-medium line-clamp-2',
            }, videoInfo.title || 'No caption'),
            React.createElement('p', {
              className: 'text-xs text-muted-foreground',
            }, `@${videoInfo.author}`),
            // Stats row
            React.createElement('div', { className: 'flex flex-wrap gap-3 text-xs text-muted-foreground' },
              React.createElement('span', { className: 'flex items-center gap-1' },
                EyeIcon && React.createElement(EyeIcon, { className: 'w-3 h-3' }),
                formatNumber(videoInfo.viewCount),
              ),
              React.createElement('span', { className: 'flex items-center gap-1' },
                HeartIcon && React.createElement(HeartIcon, { className: 'w-3 h-3' }),
                formatNumber(videoInfo.likeCount),
              ),
              React.createElement('span', { className: 'flex items-center gap-1' },
                MessageCircleIcon && React.createElement(MessageCircleIcon, { className: 'w-3 h-3' }),
                formatNumber(videoInfo.commentCount),
              ),
              React.createElement('span', { className: 'flex items-center gap-1' },
                ShareIcon && React.createElement(ShareIcon, { className: 'w-3 h-3' }),
                formatNumber(videoInfo.shareCount),
              ),
            ),
            // Music
            videoInfo.musicTitle && React.createElement('p', {
              className: 'flex items-center gap-1 text-xs text-muted-foreground',
            },
              MusicIcon && React.createElement(MusicIcon, { className: 'w-3 h-3' }),
              `${videoInfo.musicTitle}${videoInfo.musicAuthor ? ` - ${videoInfo.musicAuthor}` : ''}`,
            ),
          ),
        ),
      ),
    ),
  )
}

// ---------------------------------------------------------------------------
// DownloadProgressBar Component
// ---------------------------------------------------------------------------

function DownloadProgressBar() {
  const { React, lucideIcons } = shared
  const { progress } = useDownloadProgress()
  const LoaderIcon = lucideIcons['Loader2']
  const CheckIcon = lucideIcons['Check']
  const XIcon = lucideIcons['X']

  if (!progress) return null

  const statusIcon = progress.status === 'completed'
    ? CheckIcon && React.createElement(CheckIcon, { className: 'w-4 h-4 text-green-500' })
    : progress.status === 'error'
    ? XIcon && React.createElement(XIcon, { className: 'w-4 h-4 text-destructive' })
    : LoaderIcon && React.createElement(LoaderIcon, { className: 'w-4 h-4 animate-spin' })

  const statusText = progress.status === 'completed'
    ? 'Download complete'
    : progress.status === 'error'
    ? progress.error || 'Download failed'
    : progress.status === 'cancelled'
    ? 'Download cancelled'
    : `${progress.percentage}% - ${formatBytes(progress.downloadedBytes)} of ${formatBytes(progress.totalBytes)} (${formatSpeed(progress.speed)})`

  return React.createElement('div', {
    className: 'bg-muted/50 rounded-lg p-3 space-y-2',
  },
    React.createElement('div', { className: 'flex items-center justify-between text-sm' },
      React.createElement('div', { className: 'flex items-center gap-2' },
        statusIcon,
        React.createElement('span', { className: 'text-muted-foreground' }, statusText),
      ),
      progress.eta > 0 && progress.status === 'downloading' && React.createElement('span', {
        className: 'text-xs text-muted-foreground',
      }, `ETA: ${progress.eta}s`),
    ),
    progress.status === 'downloading' && React.createElement('div', {
      className: 'w-full bg-muted rounded-full h-1.5',
    },
      React.createElement('div', {
        className: 'bg-primary h-1.5 rounded-full transition-all duration-300',
        style: { width: `${progress.percentage}%` },
      }),
    ),
  )
}

// ---------------------------------------------------------------------------
// VideoCard Component
// ---------------------------------------------------------------------------

function VideoCard({ download, onSelect, onDelete }: {
  download: TikTokDownload
  onSelect: (download: TikTokDownload) => void
  onDelete: (id: string) => void
}) {
  const { React, lucideIcons } = shared
  const { useState } = React
  const [showConfirm, setShowConfirm] = useState(false)

  const TrashIcon = lucideIcons['Trash2']
  const ClockIcon = lucideIcons['Clock']

  const thumbnailUrl = download.thumbnailPath
    ? `app://local/tiktok/${download.id}/thumbnail.jpg`
    : undefined

  return React.createElement('div', {
    className: 'group relative rounded-lg overflow-hidden bg-muted/30 border border-border/50 hover:border-border transition-colors cursor-pointer',
    onClick: () => onSelect(download),
  },
    // Thumbnail
    React.createElement('div', { className: 'relative aspect-[9/16] bg-muted' },
      thumbnailUrl
        ? React.createElement('img', {
            src: thumbnailUrl,
            alt: download.title,
            className: 'w-full h-full object-cover',
          })
        : React.createElement('div', {
            className: 'w-full h-full flex items-center justify-center text-muted-foreground',
          }, 'No thumbnail'),
      // Duration badge
      React.createElement('div', {
        className: 'absolute bottom-2 right-2 bg-black/70 text-white text-xs px-1.5 py-0.5 rounded',
      }, download.postType === 'slideshow'
        ? `${download.imageCount || 0} images`
        : formatDuration(download.duration)),
      // Delete button
      React.createElement('button', {
        className: 'absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/70 hover:bg-destructive text-white rounded-full p-1.5',
        onClick: (e: any) => {
          e.stopPropagation()
          if (showConfirm) {
            onDelete(download.id)
            setShowConfirm(false)
          } else {
            setShowConfirm(true)
            setTimeout(() => setShowConfirm(false), 3000)
          }
        },
      },
        TrashIcon && React.createElement(TrashIcon, { className: 'w-3 h-3' }),
      ),
      showConfirm && React.createElement('div', {
        className: 'absolute top-2 left-2 bg-destructive text-destructive-foreground text-xs px-2 py-1 rounded',
      }, 'Click again to delete'),
    ),
    // Info
    React.createElement('div', { className: 'p-2.5 space-y-1' },
      React.createElement('p', {
        className: 'text-xs font-medium line-clamp-2 leading-tight',
      }, download.title || 'No caption'),
      React.createElement('p', {
        className: 'text-xs text-muted-foreground',
      }, `@${download.author}`),
      React.createElement('div', {
        className: 'flex items-center gap-1 text-xs text-muted-foreground',
      },
        ClockIcon && React.createElement(ClockIcon, { className: 'w-3 h-3' }),
        formatDate(download.downloadedAt),
      ),
    ),
  )
}

// ---------------------------------------------------------------------------
// SlideshowViewer Component
// ---------------------------------------------------------------------------

function SlideshowViewer({ download }: { download: TikTokDownload }) {
  const { React, Button, lucideIcons } = shared
  const { useState } = React
  const [currentIndex, setCurrentIndex] = useState(0)

  const ChevronLeftIcon = lucideIcons['ChevronLeft']
  const ChevronRightIcon = lucideIcons['ChevronRight']

  const imageCount = download.imageCount || 0
  if (imageCount === 0) {
    return React.createElement('div', {
      className: 'flex items-center justify-center h-48 bg-muted rounded-lg text-muted-foreground',
    }, 'No images available')
  }

  // Determine file extension (try webp first, fall back to jpg)
  const getImageSrc = (index: number) =>
    `app://local/tiktok/${download.id}/image_${index + 1}.jpg`

  return React.createElement('div', { className: 'space-y-3' },
    // Current image
    React.createElement('div', {
      className: 'relative rounded-lg overflow-hidden bg-black flex justify-center',
    },
      React.createElement('img', {
        src: getImageSrc(currentIndex),
        alt: `Slide ${currentIndex + 1}`,
        className: 'max-h-[60vh] max-w-full object-contain',
      }),
      // Navigation arrows
      imageCount > 1 && currentIndex > 0 && React.createElement('button', {
        onClick: () => setCurrentIndex(i => Math.max(0, i - 1)),
        className: 'absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-1.5 transition-colors',
      }, ChevronLeftIcon && React.createElement(ChevronLeftIcon, { className: 'w-5 h-5' })),
      imageCount > 1 && currentIndex < imageCount - 1 && React.createElement('button', {
        onClick: () => setCurrentIndex(i => Math.min(imageCount - 1, i + 1)),
        className: 'absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-1.5 transition-colors',
      }, ChevronRightIcon && React.createElement(ChevronRightIcon, { className: 'w-5 h-5' })),
      // Counter
      imageCount > 1 && React.createElement('div', {
        className: 'absolute bottom-2 left-1/2 -translate-x-1/2 bg-black/60 text-white text-xs px-2.5 py-1 rounded-full',
      }, `${currentIndex + 1} / ${imageCount}`),
    ),
    // Dot indicators
    imageCount > 1 && React.createElement('div', {
      className: 'flex justify-center gap-1.5',
    },
      ...Array.from({ length: imageCount }, (_, i) =>
        React.createElement('button', {
          key: i,
          onClick: () => setCurrentIndex(i),
          className: `w-1.5 h-1.5 rounded-full transition-colors ${i === currentIndex ? 'bg-foreground' : 'bg-muted-foreground/30'}`,
        }),
      ),
    ),
  )
}

// ---------------------------------------------------------------------------
// VideoDetail Component
// ---------------------------------------------------------------------------

function VideoDetail({ download, onBack, onDelete }: {
  download: TikTokDownload
  onBack: () => void
  onDelete: (id: string) => void
}) {
  const { React, Button, Card, CardContent, lucideIcons } = shared
  const { useState } = React

  const ArrowLeftIcon = lucideIcons['ArrowLeft']
  const EyeIcon = lucideIcons['Eye']
  const HeartIcon = lucideIcons['Heart']
  const MessageCircleIcon = lucideIcons['MessageCircle']
  const ShareIcon = lucideIcons['Share2']
  const BookmarkIcon = lucideIcons['Bookmark']
  const MusicIcon = lucideIcons['Music']
  const FolderOpenIcon = lucideIcons['FolderOpen']
  const TrashIcon = lucideIcons['Trash2']
  const ExternalLinkIcon = lucideIcons['ExternalLink']
  const HardDriveIcon = lucideIcons['HardDrive']
  const CalendarIcon = lucideIcons['Calendar']
  const [confirmDelete, setConfirmDelete] = useState(false)

  const videoSrc = `app://local/tiktok/${download.id}/video.mp4`

  const handleOpenInFinder = () => {
    window.electronAPI?.tiktokOpenInFinder(download.filePath)
  }

  const handleDelete = () => {
    if (confirmDelete) {
      window.electronAPI?.tiktokDeleteDownload(download.id)
      onDelete(download.id)
    } else {
      setConfirmDelete(true)
      setTimeout(() => setConfirmDelete(false), 3000)
    }
  }

  return React.createElement('div', { className: 'space-y-4' },
    // Back button
    React.createElement('button', {
      onClick: onBack,
      className: 'flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors',
    },
      ArrowLeftIcon && React.createElement(ArrowLeftIcon, { className: 'w-4 h-4' }),
      'Back to library',
    ),

    // Media viewer
    download.postType === 'slideshow'
      ? React.createElement(SlideshowViewer, { download })
      : React.createElement('div', {
          className: 'relative rounded-lg overflow-hidden bg-black max-h-[60vh] flex justify-center',
        },
          React.createElement('video', {
            src: videoSrc,
            controls: true,
            className: 'max-h-[60vh] max-w-full',
            playsInline: true,
          }),
        ),

    // Title and author
    React.createElement('div', { className: 'space-y-1' },
      React.createElement('h2', { className: 'text-base font-medium' },
        download.title || 'No caption',
      ),
      React.createElement('p', { className: 'text-sm text-muted-foreground' },
        `@${download.author}${download.authorNickname ? ` (${download.authorNickname})` : ''}`,
      ),
    ),

    // Stats
    React.createElement(Card, null,
      React.createElement(CardContent, { className: 'p-4' },
        React.createElement('div', { className: 'flex items-center justify-between' },
          React.createElement('div', { className: 'flex items-center gap-1.5 text-sm' },
            EyeIcon && React.createElement(EyeIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', { className: 'font-medium' }, formatNumber(download.viewCount)),
            React.createElement('span', { className: 'text-muted-foreground' }, 'views'),
          ),
          React.createElement('div', { className: 'flex items-center gap-1.5 text-sm' },
            HeartIcon && React.createElement(HeartIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', { className: 'font-medium' }, formatNumber(download.likeCount)),
            React.createElement('span', { className: 'text-muted-foreground' }, 'likes'),
          ),
          React.createElement('div', { className: 'flex items-center gap-1.5 text-sm' },
            MessageCircleIcon && React.createElement(MessageCircleIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', { className: 'font-medium' }, formatNumber(download.commentCount)),
            React.createElement('span', { className: 'text-muted-foreground' }, 'comments'),
          ),
          React.createElement('div', { className: 'flex items-center gap-1.5 text-sm' },
            ShareIcon && React.createElement(ShareIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', { className: 'font-medium' }, formatNumber(download.shareCount)),
            React.createElement('span', { className: 'text-muted-foreground' }, 'shares'),
          ),
          React.createElement('div', { className: 'flex items-center gap-1.5 text-sm' },
            BookmarkIcon && React.createElement(BookmarkIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', { className: 'font-medium' }, formatNumber(download.collectCount)),
            React.createElement('span', { className: 'text-muted-foreground' }, 'saves'),
          ),
        ),
      ),
    ),

    // Metadata
    React.createElement(Card, null,
      React.createElement(CardContent, { className: 'p-4' },
        React.createElement('div', { className: 'flex items-center flex-wrap gap-x-4 gap-y-1 text-sm' },
          download.musicTitle && React.createElement('div', { className: 'flex items-center gap-1.5' },
            MusicIcon && React.createElement(MusicIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', null,
              `${download.musicTitle}${download.musicAuthor ? ` - ${download.musicAuthor}` : ''}`,
            ),
          ),
          React.createElement('div', { className: 'flex items-center gap-1.5' },
            CalendarIcon && React.createElement(CalendarIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', null, `Downloaded ${formatDate(download.downloadedAt)}`),
          ),
          React.createElement('div', { className: 'flex items-center gap-1.5' },
            HardDriveIcon && React.createElement(HardDriveIcon, { className: 'w-4 h-4 text-muted-foreground' }),
            React.createElement('span', null,
              `${formatBytes(download.fileSize)}${download.resolution ? ` - ${download.resolution}` : ''}`,
            ),
          ),
        ),
      ),
    ),

    // Actions
    React.createElement('div', { className: 'flex gap-2' },
      React.createElement(Button, {
        variant: 'outline',
        size: 'sm',
        onClick: handleOpenInFinder,
      },
        FolderOpenIcon && React.createElement(FolderOpenIcon, { className: 'w-4 h-4 mr-2' }),
        'Open in Finder',
      ),
      React.createElement(Button, {
        variant: 'outline',
        size: 'sm',
        onClick: () => {
          if (download.url) {
            require('electron')?.shell?.openExternal?.(download.url)
          }
        },
      },
        ExternalLinkIcon && React.createElement(ExternalLinkIcon, { className: 'w-4 h-4 mr-2' }),
        'Open on TikTok',
      ),
      React.createElement(Button, {
        variant: confirmDelete ? 'destructive' : 'outline',
        size: 'sm',
        onClick: handleDelete,
      },
        TrashIcon && React.createElement(TrashIcon, { className: 'w-4 h-4 mr-2' }),
        confirmDelete ? 'Confirm Delete' : 'Delete',
      ),
    ),
  )
}

// ---------------------------------------------------------------------------
// VideoLibrary Component
// ---------------------------------------------------------------------------

function VideoLibrary({ downloads, onSelect, onDelete }: {
  downloads: TikTokDownload[]
  onSelect: (download: TikTokDownload) => void
  onDelete: (id: string) => void
}) {
  const { React, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, lucideIcons } = shared
  const { useState, useMemo } = React

  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'date' | 'author' | 'duration'>('date')
  const SearchIcon = lucideIcons['Search']

  const filtered = useMemo(() => {
    let result = downloads.filter(d => d.status === 'completed')

    if (search) {
      const q = search.toLowerCase()
      result = result.filter(d =>
        d.title.toLowerCase().includes(q) ||
        d.author.toLowerCase().includes(q) ||
        d.authorNickname?.toLowerCase().includes(q)
      )
    }

    result.sort((a, b) => {
      switch (sortBy) {
        case 'author': return a.author.localeCompare(b.author)
        case 'duration': return b.duration - a.duration
        default: return new Date(b.downloadedAt).getTime() - new Date(a.downloadedAt).getTime()
      }
    })

    return result
  }, [downloads, search, sortBy])

  if (downloads.filter(d => d.status === 'completed').length === 0) {
    return React.createElement(EmptyState)
  }

  return React.createElement('div', { className: 'space-y-4' },
    // Search and sort
    React.createElement('div', { className: 'flex gap-2 items-center' },
      React.createElement('div', { className: 'relative flex-1' },
        SearchIcon && React.createElement(SearchIcon, {
          className: 'absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none',
        }),
        React.createElement(Input, {
          type: 'text',
          placeholder: 'Search downloads...',
          value: search,
          onChange: (e: any) => setSearch(e.target.value),
          style: { paddingLeft: '2.25rem' },
        }),
      ),
      React.createElement(Select, {
        value: sortBy,
        onValueChange: (value: string) => setSortBy(value as any),
      },
        React.createElement(SelectTrigger, { className: 'w-[130px]' },
          React.createElement(SelectValue),
        ),
        React.createElement(SelectContent, null,
          React.createElement(SelectItem, { value: 'date' }, 'Recent'),
          React.createElement(SelectItem, { value: 'author' }, 'Author'),
          React.createElement(SelectItem, { value: 'duration' }, 'Duration'),
        ),
      ),
    ),

    // Count
    React.createElement('p', {
      className: 'text-xs text-muted-foreground',
    }, `${filtered.length} video${filtered.length !== 1 ? 's' : ''}`),

    // Grid
    React.createElement('div', {
      className: 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3',
    },
      ...filtered.map(download =>
        React.createElement(VideoCard, {
          key: download.id,
          download,
          onSelect,
          onDelete,
        }),
      ),
    ),
  )
}

// ---------------------------------------------------------------------------
// TikTokSettings Component
// ---------------------------------------------------------------------------

function TikTokSettings() {
  const { React, Button, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Card, CardContent, CardHeader, CardTitle, lucideIcons } = shared
  const { useState, useEffect } = React

  const [settings, setSettings] = useState<TikTokSettings>(DEFAULT_SETTINGS)
  const [totalSize, setTotalSize] = useState(0)
  const [downloadCount, setDownloadCount] = useState(0)
  const SettingsIcon = lucideIcons['Settings']
  const HardDriveIcon = lucideIcons['HardDrive']

  useEffect(() => {
    const load = async () => {
      const stored = await api.storage.get<TikTokSettings>('settings')
      if (stored) setSettings(stored)

      const downloads = await api.storage.get<TikTokDownload[]>('downloads')
      if (downloads) {
        const completed = downloads.filter(d => d.status === 'completed')
        setDownloadCount(completed.length)
        setTotalSize(completed.reduce((sum, d) => sum + (d.fileSize || 0), 0))
      }
    }
    load()
  }, [])

  const updateSetting = async <K extends keyof TikTokSettings>(key: K, value: TikTokSettings[K]) => {
    const updated = { ...settings, [key]: value }
    setSettings(updated)
    await api.storage.set('settings', updated)
  }

  return React.createElement('div', { className: 'space-y-6' },
    React.createElement('div', { className: 'flex items-center gap-2' },
      SettingsIcon && React.createElement(SettingsIcon, { className: 'w-5 h-5' }),
      React.createElement('h3', { className: 'text-lg font-medium' }, 'TikTok Downloader'),
    ),

    // Storage info
    React.createElement(Card, null,
      React.createElement(CardContent, { className: 'p-4' },
        React.createElement('div', { className: 'flex items-center gap-3' },
          HardDriveIcon && React.createElement(HardDriveIcon, { className: 'w-5 h-5 text-muted-foreground' }),
          React.createElement('div', null,
            React.createElement('p', { className: 'text-sm font-medium' },
              `${downloadCount} video${downloadCount !== 1 ? 's' : ''} downloaded`,
            ),
            React.createElement('p', { className: 'text-xs text-muted-foreground' },
              `${formatBytes(totalSize)} total - Saved to vault/TikTok/`,
            ),
          ),
        ),
      ),
    ),

    // Download thumbnails
    React.createElement('div', { className: 'flex items-center justify-between' },
      React.createElement('div', null,
        React.createElement(Label, null, 'Download thumbnails'),
        React.createElement('p', { className: 'text-xs text-muted-foreground' }, 'Save thumbnail image alongside video'),
      ),
      React.createElement('button', {
        onClick: () => updateSetting('downloadThumbnails', !settings.downloadThumbnails),
        className: `relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${settings.downloadThumbnails ? 'bg-primary' : 'bg-input'}`,
      },
        React.createElement('span', {
          className: `inline-block h-4 w-4 transform rounded-full bg-background transition-transform ${settings.downloadThumbnails ? 'translate-x-4' : 'translate-x-0.5'}`,
        }),
      ),
    ),
  )
}

// ---------------------------------------------------------------------------
// TikTokPage (Main Page Component)
// ---------------------------------------------------------------------------

function TikTokPage() {
  const { React } = shared
  const { useState, useCallback } = React
  const { downloads, addDownload, removeDownload } = useDownloads()
  const [selectedVideo, setSelectedVideo] = useState<TikTokDownload | null>(null)

  const handleDownloadStarted = useCallback((download: TikTokDownload) => {
    addDownload(download)
  }, [addDownload])

  const handleDelete = useCallback(async (id: string) => {
    await removeDownload(id)
    if (selectedVideo?.id === id) {
      setSelectedVideo(null)
    }
  }, [removeDownload, selectedVideo])

  const handleSelectVideo = useCallback((download: TikTokDownload) => {
    setSelectedVideo(download)
  }, [])

  const handleBack = useCallback(() => {
    setSelectedVideo(null)
  }, [])

  // Detail view
  if (selectedVideo) {
    return React.createElement('div', {
      className: 'h-full overflow-y-auto p-6',
    },
      React.createElement('div', { className: 'max-w-2xl mx-auto' },
        React.createElement(VideoDetail, {
          download: selectedVideo,
          onBack: handleBack,
          onDelete: handleDelete,
        }),
      ),
    )
  }

  // Main view
  return React.createElement('div', {
    className: 'h-full overflow-y-auto p-6',
  },
    React.createElement('div', { className: 'max-w-4xl mx-auto space-y-6' },
      // Header
      React.createElement('div', null,
        React.createElement('h1', { className: 'text-2xl font-bold' }, 'TikTok Downloader'),
        React.createElement('p', { className: 'text-sm text-muted-foreground mt-1' },
          'Download and save TikTok videos to your knowledge base',
        ),
      ),

      // Download Form
      React.createElement(DownloadForm, { onDownloadStarted: handleDownloadStarted }),

      // Download Progress
      React.createElement(DownloadProgressBar),

      // Video Library
      React.createElement(VideoLibrary, {
        downloads,
        onSelect: handleSelectVideo,
        onDelete: handleDelete,
      }),
    ),
  )
}

// ---------------------------------------------------------------------------
// Plugin Activation
// ---------------------------------------------------------------------------

export function activate(pluginApi: PluginAPI, sharedDeps: SharedDependencies) {
  api = pluginApi
  shared = sharedDeps

  // Initialize hooks
  useDownloads = createUseDownloads(shared.React, api.storage)
  useDownloadProgress = createUseDownloadProgress(shared.React)
  useVideoInfo = createUseVideoInfo(shared.React)

  console.log(`[${api.pluginId}] Activating TikTok Downloader plugin...`)

  // Register sidebar item
  api.ui.registerSidebarItem({
    id: 'tiktok',
    title: 'TikTok',
    icon: 'Download',
    customIcon: TikTokIcon,
    route: '/tiktok',
    order: 40,
  })

  // Register route
  api.ui.registerRoute({
    path: '/tiktok',
    component: TikTokPage,
  })

  // Register settings panel
  api.ui.registerSettingsPanel({
    id: 'tiktok-settings',
    component: TikTokSettings,
    order: 20,
  })

  console.log(`[${api.pluginId}] TikTok Downloader plugin activated`)
}
