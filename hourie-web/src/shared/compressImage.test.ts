import { afterEach, describe, expect, it, vi } from 'vitest'
import { compressImage, fittedSize } from './compressImage'

afterEach(() => vi.unstubAllGlobals())

describe('fittedSize', () => {
  it('brings the longest side to 1600 px and never enlarges', () => {
    expect(fittedSize(4000, 3000)).toEqual({ width: 1600, height: 1200 })
    expect(fittedSize(3000, 4000)).toEqual({ width: 1200, height: 1600 })
    expect(fittedSize(800, 600)).toEqual({ width: 800, height: 600 })
  })
})

describe('compressImage', () => {
  it('replaces a heavy photo with a lighter JPEG', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() }))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['small'], { type: 'image/jpeg' })))
    const photo = new File([new Uint8Array(900 * 1024)], 'panne.png', { type: 'image/png' })

    const result = await compressImage(photo)

    expect(result.name).toBe('panne.jpg')
    expect(result.type).toBe('image/jpeg')
    expect(result.size).toBeLessThan(photo.size)
  })

  it('leaves documents and unreadable files alone', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('broken')))
    const pdf = new File(['%PDF'], 'facture.pdf', { type: 'application/pdf' })
    const broken = new File(['x'], 'photo.jpg', { type: 'image/jpeg' })

    expect(await compressImage(pdf)).toBe(pdf)
    expect(await compressImage(broken)).toBe(broken)
  })
})
