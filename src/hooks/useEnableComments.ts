import { useEffect,useState } from 'react';

interface RuntimeConfig {
  EnableComments: boolean;
  EnableSimilarRecommendations?: boolean;
}

export function useEnableComments(feature: 'comments' | 'similar' = 'comments'): boolean {
  const [enableComments, setEnableComments] = useState(true);

  useEffect(() => {
    // 在客户端获取运行时配置
    if (typeof window !== 'undefined') {
      const runtimeConfig = (window as any).RUNTIME_CONFIG as RuntimeConfig;
      const fallback = runtimeConfig?.EnableComments ?? true;
      setEnableComments(feature === 'similar' ? runtimeConfig?.EnableSimilarRecommendations ?? fallback : fallback);
    }
  }, [feature]);

  return enableComments;
}