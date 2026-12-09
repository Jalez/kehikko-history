import 'kehikot-module-protocol/testing/setup'
/* ↑ The shared test preload (protocol 2.104.0), first: the running app's environment never reaches a test. */

import { GlobalRegistrator } from '@happy-dom/global-registrator'

/**
 * A document, for the tests that render one.
 *
 * Registered globally rather than per-file because half the value of these tests
 * is that they run the real components — the words on screen are the thing being
 * asserted, and a fake renderer would let a component say something different
 * from what it says in a browser.
 */
GlobalRegistrator.register()

/* No host is asked which folders are derived unless a test says so. */
import { setKnownDerived } from '../git/folders.ts'
setKnownDerived([], Number.POSITIVE_INFINITY)
