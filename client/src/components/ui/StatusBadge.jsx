const STYLES = {
  published: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  draft: 'bg-amber-50 text-amber-700 ring-amber-200',
};

const LABELS = {
  published: 'Published',
  draft: 'Draft',
};

const StatusBadge = ({ status }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${STYLES[status] || STYLES.draft}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${status === 'published' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
    {LABELS[status] || status}
  </span>
);

export default StatusBadge;
