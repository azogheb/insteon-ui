import { describe, it, expect } from 'vitest'
import { ledToPct, pctToLed, hasLeds, LED_MIN, LED_MAX } from '../src/lib/insteon.js'

describe('LED brightness mapping', () => {
  it('maps the device range 0..127 linearly onto 0..100 %', () => {
    expect([LED_MIN, LED_MAX]).toEqual([0, 127])
    expect([pctToLed(0), pctToLed(50), pctToLed(100)]).toEqual([0, 64, 127])
    // values read from the real network: Master Bedroom 0, Garage 3, keypads 26, Dining Table 63
    expect([0, 3, 26, 63, 127].map(ledToPct)).toEqual([0, 2, 20, 50, 100])
  })
  it('clamps out-of-range input', () => {
    expect(pctToLed(-5)).toBe(0)
    expect(pctToLed(150)).toBe(127)
    expect(ledToPct(255)).toBe(100)
  })
  it('round-trips: every percent survives, and a device value moves by at most 1 step', () => {
    for (let p = 0; p <= 100; p++) expect(ledToPct(pctToLed(p))).toBe(p)
    for (let v = 0; v <= 127; v++) expect(Math.abs(pctToLed(ledToPct(v)) - v)).toBeLessThanOrEqual(1)
  })
  it('knows which models have LEDs', () => {
    expect(['2477D', '2477S', '2487S'].every(hasLeds)).toBe(true)
    expect(hasLeds('2413U')).toBe(false)
  })
})
