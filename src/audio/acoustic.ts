// The double bass was recorded plucked at three strengths, three times each; the rest of these
// instruments once. Shared with the sample builder.
export const UPRIGHT = [1, 2, 3]
export const PLUCKS = 3

export const takes = (inst: string) => (inst === 'bass' ? UPRIGHT.flatMap((layer) => Array.from({ length: PLUCKS }, (_, i) => layer * 10 + i + 1)) : [0])

export function sampleId(inst: string, base: number, take: number) {
  return `${inst}/${base}${take ? '-' + take : ''}`
}
