/**
 * Putting the owner's switches back.
 *
 * A test file that flips a switch writes a row in the shared database, and the next file in the same shard inherits it.
 * That is how a test that closes a feature ends up asserting against another file's open one. Every file that touches a
 * switch calls this once at the end: the rows it touched are removed, which is what a fresh install looks like, so a
 * switch nobody opened reads as off again.
 */
export function restoreSwitches(prisma, keys) {
  return async () => {
    await prisma.featureSwitch.deleteMany({ where: { key: { in: keys } } });
  };
}
