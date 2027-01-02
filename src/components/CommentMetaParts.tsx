'use client';

export function CommentRatingStars({ rating }: { rating: number | null }) {
  if (rating === null) return null;

  return (
    <div className='flex items-center gap-0.5'>
      {[1, 2, 3, 4, 5].map((star) => (
        <svg
          key={star}
          className='w-4 h-4'
          fill={star <= rating ? 'var(--ptv-rating)' : 'var(--ptv-line)'}
          viewBox='0 0 24 24'
        >
          <path d='M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z' />
        </svg>
      ))}
    </div>
  );
}

export function CommentVoteCount({ votes }: { votes: number }) {
  if (votes <= 0) return null;

  return (
    <div className='flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400'>
      <svg
        className='w-4 h-4'
        fill='none'
        stroke='currentColor'
        viewBox='0 0 24 24'
      >
        <path
          strokeLinecap='round'
          strokeLinejoin='round'
          strokeWidth='2'
          d='M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5'
        />
      </svg>
      <span>{votes}</span>
    </div>
  );
}
