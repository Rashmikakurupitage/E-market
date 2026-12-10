import PageSkeleton from '../../src/components/PageSkeleton';

// Shown straight away while this page loads (slow mobile data), instead of a blank screen
export default function Loading() {
  return <PageSkeleton page="dashboard" />;
}
