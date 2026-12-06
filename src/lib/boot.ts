/**
 * Boot state shared by the launch splash (LaunchIntro) and the page loaders (FullPageLoader).
 * The installed app used to show two loaders in a row: the splash, then the loader's own
 * ring animation restarting underneath when auth/data was still loading. Now the splash
 * stays up while any boot loader is mounted ("holds"), and those loaders draw nothing
 * of their own while the splash is visible, so the user sees one animation, once.
 */
type Listener = () => void;
const listeners = new Set<Listener>();
let holds = 0;
let introVisible = false;

const emit = () => listeners.forEach((l) => l());

export const boot = {
  subscribe(l: Listener) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  holds: () => holds,
  introVisible: () => introVisible,
  setIntroVisible(v: boolean) {
    if (introVisible !== v) {
      introVisible = v;
      emit();
    }
  },
  /** A boot loader is on screen; returns the release function. */
  hold() {
    holds++;
    emit();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      holds = Math.max(0, holds - 1);
      emit();
    };
  },
};
