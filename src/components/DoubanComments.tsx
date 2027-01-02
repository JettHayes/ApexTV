'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';


import { Eye } from 'lucide-react';
import { useCallback,useEffect, useState } from 'react';

import { CommentRatingStars, CommentVoteCount } from '@/components/CommentMetaParts';
import { ApexButton } from '@/components/ui/ApexButton';
import { useEnableComments } from '@/hooks/useEnableComments';

interface DoubanComment {
  id: string;
  userName: string;
  userAvatar: string;
  userUrl: string;
  rating: number | null;
  content: string;
  time: string;
  votes: number;
}

interface DoubanCommentsProps {
  doubanId: number;
}

// 获取运行时配置的类型
interface RuntimeConfig {
  EnableComments: boolean;
}

export default function DoubanComments({ doubanId }: DoubanCommentsProps) {
  const [comments, setComments] = useState<DoubanComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [hasStartedLoading, setHasStartedLoading] = useState(false);
  const limit = 20;

  const enableComments = useEnableComments();

  const fetchComments = useCallback(async (startIndex: number) => {
    try {
      console.log('正在获取评论，起始位置:', startIndex);
      setLoading(true);
      setError(null);

      const response = await fetch(
        `/api/douban-comments?id=${doubanId}&start=${startIndex}&limit=${limit}`
      );

      if (!response.ok) {
        throw new Error('获取评论失败');
      }

      const data = await readJsonResponse<any>(response, "内容操作");
      console.log('获取到评论数据:', {
        newComments: data.comments.length,
        total: data.total,
        hasMore: data.hasMore,
        start: data.start,
      });

      if (startIndex === 0) {
        setComments(data.comments);
      } else {
        setComments((prev) => {
          console.log('追加评论，之前:', prev.length, '新增:', data.comments.length);
          return [...prev, ...data.comments];
        });
      }

      setTotal(data.total);
      setHasMore(data.hasMore);
      console.log('更新后状态 - hasMore:', data.hasMore, 'total:', data.total);
    } catch (err) {
      reportAppError(err, "获取评论失败");
      setError(formatAppError(err, "内容操作"));
    } finally {
      setLoading(false);
    }
  }, [doubanId]);

  useEffect(() => {
    // 重置状态当 doubanId 变化时
    setHasStartedLoading(false);
    setComments([]);
    setLoading(false);
    setError(null);
    setTotal(0);
    setHasMore(false);
  }, [doubanId]); // 只在 doubanId 变化时重新获取

  const startLoading = () => {
    console.log('开始加载评论');
    setHasStartedLoading(true);
    fetchComments(0);
  };

  const loadMore = () => {
    console.log('点击加载更多，当前状态:', {
      loading,
      hasMore,
      commentsLength: comments.length,
    });
    if (!loading && hasMore) {
      // 使用当前已加载的评论数量作为下一页的起始位置
      fetchComments(comments.length);
    }
  };

  // 如果评论功能被禁用，不显示任何内容
  if (!enableComments) {
    return null;
  }

  // 初始状态：显示查看评论按钮
  if (!hasStartedLoading) {
    return (
      <div className='flex flex-col items-center justify-center py-12'>
        <div className='text-gray-500 dark:text-gray-400 mb-4'>
          <svg className='w-16 h-16 mx-auto mb-4 opacity-50' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={1.5} d='M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' />
          </svg>
          <p className='text-center'>点击查看豆瓣评论</p>
        </div>
        <ApexButton
          tone='primary'
          size='md'
          pull={false}
          icon={<Eye aria-hidden='true' />}
          iconPosition='start'
          onClick={startLoading}
        >
          查看评论
        </ApexButton>
      </div>
    );
  }

  if (loading && comments.length === 0) {
    return (
      <div className='flex items-center justify-center py-12'>
        <div className='animate-spin rounded-full h-8 w-8 border-b-2 border-green-500'></div>
        <span className='ml-3 text-gray-600 dark:text-gray-400'>
          加载评论中...
        </span>
      </div>
    );
  }

  if (error && comments.length === 0) {
    return (
      <div className='text-center py-12'>
        <div className='text-red-500 mb-2'>❌</div>
        <p className='text-gray-600 dark:text-gray-400'>{error}</p>
        <ApexButton
          tone='primary'
          size='md'
          pull={false}
          className='mt-4'
          onClick={startLoading}
        >
          重试
        </ApexButton>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      {/* 头部统计 */}
      {total > 0 && (
        <div className='text-sm text-gray-600 dark:text-gray-400'>
          {total > comments.length ? `共 ${total} 条短评` : `已加载 ${comments.length} 条短评`}
        </div>
      )}

      {/* 评论列表 */}
      <div className='space-y-4'>
        {comments.map((comment) => (
          <div
            key={comment.id}
            className='ptv-fade-in bg-gray-50 dark:bg-gray-800/50 border border-apex-line/60 rounded-lg p-4 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors'
          >
            {/* 用户信息 */}
            <div className='flex items-start gap-3 mb-3'>
              {/* 头像 */}
              <a
                href={comment.userUrl}
                target='_blank'
                rel='noopener noreferrer'
                className='flex-shrink-0'
              >
                <img
                  src={comment.userAvatar}
                  alt={comment.userName}
                  className='w-10 h-10 rounded-full'
                  onError={(e) => {
                    e.currentTarget.src =
                      'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23ccc"%3E%3Cpath d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 3c1.66 0 3 1.34 3 3s-1.34 3-3 3-3-1.34-3-3 1.34-3 3-3zm0 14.2c-2.5 0-4.71-1.28-6-3.22.03-1.99 4-3.08 6-3.08 1.99 0 5.97 1.09 6 3.08-1.29 1.94-3.5 3.22-6 3.22z"/%3E%3C/svg%3E';
                  }}
                />
              </a>

              {/* 用户名和评分 */}
              <div className='flex-1 min-w-0'>
                <div className='flex items-center gap-2 flex-wrap'>
                  <a
                    href={comment.userUrl}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='font-medium text-gray-900 dark:text-white hover:text-green-600 dark:hover:text-green-400'
                  >
                    {comment.userName}
                  </a>
                  <CommentRatingStars rating={comment.rating} />
                </div>

                {/* 时间 */}
                <div className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  {comment.time}
                </div>
              </div>

              {/* 有用数 */}
              <CommentVoteCount votes={comment.votes} />
            </div>

            {/* 评论内容 */}
            <div className='text-gray-700 dark:text-gray-300 leading-relaxed whitespace-pre-wrap'>
              {comment.content}
            </div>
          </div>
        ))}
      </div>

      {/* 加载更多按钮 */}
      {hasMore && (
        <div className='flex justify-center pt-4'>
          <ApexButton
            tone='primary'
            size='md'
            pull={false}
            onClick={loadMore}
            disabled={loading}
          >
            {loading ? '加载中...' : '加载更多'}
          </ApexButton>
        </div>
      )}

      {/* 没有更多了 */}
      {!hasMore && comments.length > 0 && (
        <div className='text-center text-sm text-gray-500 dark:text-gray-400 py-4'>
          没有更多评论了
        </div>
      )}
    </div>
  );
}
