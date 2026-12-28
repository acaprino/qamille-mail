import { expect } from '@playwright/test';

/** Sigrid's «To» takes the focus once more at the frame after it got it. On a busy machine that frame lasts a fifth of a
 *  second, and what a test types elsewhere meanwhile ends in «To»: wait here after a draft opens and after writing in «To». */
export async function settled(to) {
  await expect(to).toBeFocused();
  await to.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
