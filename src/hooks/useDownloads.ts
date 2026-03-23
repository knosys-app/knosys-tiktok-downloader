import type { TikTokDownload } from '../types'

type React = typeof import('react')

const STORAGE_KEY = 'downloads'

export function createUseDownloads(
  React: React,
  storage: {
    get: <T>(key: string) => Promise<T | null>
    set: <T>(key: string, value: T) => Promise<void>
  }
) {
  const { useState, useEffect, useCallback } = React

  return function useDownloads() {
    const [downloads, setDownloads] = useState<TikTokDownload[]>([])
    const [loading, setLoading] = useState(true)

    const loadDownloads = useCallback(async () => {
      try {
        const stored = await storage.get<TikTokDownload[]>(STORAGE_KEY)
        setDownloads(stored || [])
      } catch (error) {
        console.error('Failed to load downloads:', error)
      } finally {
        setLoading(false)
      }
    }, [])

    useEffect(() => {
      loadDownloads()
    }, [loadDownloads])

    const addDownload = useCallback(async (download: TikTokDownload) => {
      setDownloads(prev => {
        const filtered = prev.filter(d => d.id !== download.id)
        const updated = [download, ...filtered]
        storage.set(STORAGE_KEY, updated)
        return updated
      })
    }, [])

    const removeDownload = useCallback(async (id: string) => {
      setDownloads(prev => {
        const updated = prev.filter(d => d.id !== id)
        storage.set(STORAGE_KEY, updated)
        return updated
      })
    }, [])

    const updateDownload = useCallback(async (id: string, updates: Partial<TikTokDownload>) => {
      setDownloads(prev => {
        const updated = prev.map(d => d.id === id ? { ...d, ...updates } : d)
        storage.set(STORAGE_KEY, updated)
        return updated
      })
    }, [])

    const getCompletedDownloads = useCallback(() => {
      return downloads.filter(d => d.status === 'completed')
    }, [downloads])

    return {
      downloads,
      loading,
      addDownload,
      removeDownload,
      updateDownload,
      getCompletedDownloads,
      refresh: loadDownloads,
    }
  }
}
