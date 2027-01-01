/**
 * 기기가 가로로 누워 있는지.
 * 화면 폭 > 높이로 재면 안 된다 — 키보드가 올라와 높이가 줄어든 것을 가로로 착각한다.
 */
export function isDeviceLandscape(): boolean {
  const type = screen.orientation?.type;
  if (type) return type.startsWith("landscape");
  const angle = (window as unknown as { orientation?: number }).orientation;
  if (typeof angle === "number") return Math.abs(angle) === 90;
  return window.innerWidth > window.innerHeight;
}
