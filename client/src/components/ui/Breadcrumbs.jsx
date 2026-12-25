import { Link } from 'react-router-dom';
import { FiChevronRight, FiHome } from 'react-icons/fi';

// items: [{ label, to }] — the last item is rendered as plain text (current page)
const Breadcrumbs = ({ items }) => (
  <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
    <Link to="/" className="flex items-center gap-1 hover:text-primary-700">
      <FiHome size={13} />
    </Link>
    {items.map((item, i) => {
      const isLast = i === items.length - 1;
      return (
        <span key={i} className="flex items-center gap-1.5">
          <FiChevronRight size={13} className="text-gray-300" />
          {isLast || !item.to ? (
            <span className="max-w-[16rem] truncate font-medium text-gray-700" aria-current={isLast ? 'page' : undefined}>
              {item.label}
            </span>
          ) : (
            <Link to={item.to} className="max-w-[16rem] truncate hover:text-primary-700">
              {item.label}
            </Link>
          )}
        </span>
      );
    })}
  </nav>
);

export default Breadcrumbs;
