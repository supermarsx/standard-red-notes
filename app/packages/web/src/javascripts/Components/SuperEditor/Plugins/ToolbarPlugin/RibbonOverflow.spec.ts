import { ribbonCapacity } from './RibbonOverflow'
it('preserves complete groups and reserves a dropdown column only on overflow', () => {
  expect(ribbonCapacity([150, 120, 105], 387, 6, 132)).toBe(3)
  expect(ribbonCapacity([183, 244, 89, 140, 274, 176, 232, 228], 604, 6, 132)).toBe(2)
  expect(ribbonCapacity([434, 306, 327, 56], 604, 6, 132)).toBe(1)
  expect(ribbonCapacity([280, 120], 160, 6, 132)).toBe(0)
})
