import PropTypes from 'prop-types';

export function AuthCard({ title, description, children }) {
  return (
    <section className="mx-auto w-full max-w-xl rounded-3xl border border-border bg-surface p-6 shadow-sm sm:p-9">
      <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
      <p className="mt-2 leading-7 text-muted">{description}</p>
      <div className="mt-7">{children}</div>
    </section>
  );
}

AuthCard.propTypes = {
  title: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};
