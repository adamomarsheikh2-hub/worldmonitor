import { useApp } from '../state/AppContext';

export function Toast() {
  const { toast } = useApp();
  return (
    <div className={`toast glass ${toast ? 'show' : ''}`}>
      <span className="tdot" />
      <div>
        <div className="ttxt">{toast ?? ''}</div>
        <div className="tsub">No detailed profile yet — limited intelligence</div>
      </div>
    </div>
  );
}
