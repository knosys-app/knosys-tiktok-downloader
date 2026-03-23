import type { TikTokVideoInfo } from '../types'

type React = typeof import('react')

export function createUseVideoInfo(React: React) {
  const { useState, useCallback } = React

  return function useVideoInfo() {
    const [videoInfo, setVideoInfo] = useState<TikTokVideoInfo | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const fetchInfo = useCallback(async (url: string) => {
      setLoading(true)
      setError(null)
      setVideoInfo(null)

      try {
        const result = await window.electronAPI?.tiktokGetVideoInfo(url)
        if (result?.success && result.data) {
          setVideoInfo(result.data as TikTokVideoInfo)
        } else {
          setError(result?.error || 'Failed to fetch video info')
        }
      } catch (err: any) {
        setError(err.message || 'Failed to fetch video info')
      } finally {
        setLoading(false)
      }
    }, [])

    const clear = useCallback(() => {
      setVideoInfo(null)
      setError(null)
      setLoading(false)
    }, [])

    return { videoInfo, loading, error, fetchInfo, clear }
  }
}
