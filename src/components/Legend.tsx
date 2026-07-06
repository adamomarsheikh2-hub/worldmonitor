export function Legend() {
  return (
    <div className="legend glass">
      <div className="legt">News Relevance Score</div>
      <div className="legrow t-green">
        <span className="legd" />
        <span className="legl">High</span>
        <span className="legdesc">Act · prioritise</span>
      </div>
      <div className="legrow t-yellow">
        <span className="legd" />
        <span className="legl">Moderate</span>
        <span className="legdesc">Moderate · monitor</span>
      </div>
      <div className="legrow t-red">
        <span className="legd" />
        <span className="legl">Dormant</span>
        <span className="legdesc">Low · attention</span>
      </div>
    </div>
  );
}
