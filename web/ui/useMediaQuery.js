import { useEffect, useState } from 'preact/hooks';

/** 订阅一个媒体查询，返回当前是否匹配（无 window 时为 false）。 */
export function useMediaQuery(query) {
  const get = () => Boolean(globalThis.matchMedia?.(query).matches);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    const mq = globalThis.matchMedia?.(query);
    if (!mq) return undefined;
    const onChange = () => setMatches(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
