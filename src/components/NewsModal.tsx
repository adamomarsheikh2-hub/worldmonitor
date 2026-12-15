import { useApp } from "../state/AppContext";
import { useData } from "../state/DataContext";
import { COUNTRIES, SCORE_TIERS } from "../data/countries";
import { useRef } from "react";
import { useLang } from "../i18n";
import { ESC_LAYER, useDialogFocus, useEscape } from "../lib/useEscape";
import {
  actClass,
  displayAction,
  levelScore,
  tierFromScore,
  tintHex,
} from "../lib/scoring";

export function NewsModal() {
  const {
    newsId,
    closeNews,
    saved,
    prio,
    toggleSave,
    togglePrio,
    openCountryFromNews,
  } = useApp();
  const { newsById } = useData();
  const { t, lang } = useLang();
  useEscape(!!newsId, ESC_LAYER.news, closeNews);
  const dlg = useRef<HTMLDivElement>(null);
  useDialogFocus(!!newsId && !!newsById(newsId), dlg);

  const locale = lang === "de" ? "de-DE" : "en-GB";
  if (!newsId) return null;
  const n = newsById(newsId);
  if (!n) return null;

  const tier = tierFromScore(n.score);
  const isSaved = !!saved[n.id];
  const isPrio = !!prio[n.id];

  const related = n.related.map((name) => ({
    name,
    sub: COUNTRIES[name] ? SCORE_TIERS[COUNTRIES[name].score].label : t("nm.tracked"),
    profiled: !!COUNTRIES[name],
  }));

  return (
    <div className="scrim" onClick={closeNews}>
      <div
        className="modal"
        ref={dlg}
        role="dialog"
        aria-modal="true"
        aria-label={n.headline}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`mhead t-${tier}`}>
          <button className="mclose" aria-label={t("ui.close")} onClick={closeNews}>
            ✕
          </button>
          <div className="mtop">
            <span className="mcat">{n.category}</span>
            <span className="mcat">{n.type}</span>
            <span className="msource">
              {n.source} · {n.date} · {n.time}
            </span>
          </div>
          <div className="mhline">{n.headline}</div>
          <div className="mcountry">
            <span
              className="hidot"
              style={{ background: tintHex(n.country) }}
            />
            {n.country}
          </div>
          <div className="mscores">
            <div className="mscore">
              <div className="mscorev">{n.score}</div>
              <div className="mscorek">{t("nm.strategic")}</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.relevance)}</div>
              <div className="mscorek">{t("nm.relevance")}</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.deal)}</div>
              <div className="mscorek">{t("nm.deal")}</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.riskLevel)}</div>
              <div className="mscorek">{t("nm.risk")}</div>
            </div>
            <div className="mscore">
              <div className="mscorev">{levelScore(n.marketImpact)}</div>
              <div className="mscorek">{t("nm.market")}</div>
            </div>
          </div>
        </div>

        <div className="mbody">
          <div className="msummary">{n.summary}</div>

          {n.url && (
            <a
              className="msrclink"
              href={n.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("nm.readSource")}
            </a>
          )}

          <div className="mprov">
            {n.source}
            {n.publishedMs
              ? ` · ${t("nm.published", { d: new Date(n.publishedMs).toLocaleString(locale) })}`
              : ""}
            {n.retrievedMs
              ? ` · ${t("nm.retrieved", { d: new Date(n.retrievedMs).toLocaleString(locale) })}`
              : ""}
            {n.provider ? ` · ${t("nm.via", { p: n.provider })}` : ""}
          </div>
          {n.ai && (
            <div className="mprov mprov-ai">
              {t("nm.ai", {
                basis: t(n.ai.basis === "article" ? "nm.basisArticle" : "nm.basisSummary"),
                model: n.ai.model ? ` · ${n.ai.model}` : "",
              })}
            </div>
          )}

          {n.detail?.trim() && (
            <div className="mblock">
              <div className="mblabel">
                <span className="mbi" />
                {t("nm.detail")}
              </div>
              <div className="mbtext">{n.detail}</div>
            </div>
          )}

          {n.why?.trim() && (
            <div className="mblock">
              <div className="mblabel">
                <span className="mbi" />
                {t("nm.why")}
              </div>
              <div className="mbtext">{n.why}</div>
            </div>
          )}

          {(n.opportunity?.trim() || n.risk?.trim()) && (
            <div className="mtwo">
              {n.opportunity?.trim() && (
                <div className="mcard2 opp">
                  <div className="mc2k">{t("nm.opp")}</div>
                  <div className="mc2t">{n.opportunity}</div>
                </div>
              )}
              {n.risk?.trim() && (
                <div className="mcard2 rsk">
                  <div className="mc2k">{t("nm.risk2")}</div>
                  <div className="mc2t">{n.risk}</div>
                </div>
              )}
            </div>
          )}

          <div className="mactband">
            <span className={`act ${actClass(displayAction(n))}`}>
              <span className="actd" />
              {displayAction(n)}
            </span>
            {n.actionLine?.trim() && (
              <div>
                <div className="mabk">{t("nm.action")}</div>
                <div className="mabv">{n.actionLine}</div>
              </div>
            )}
          </div>

          {n.sectors.length > 0 && (
            <div className="mblock">
              <div className="mblabel">
                <span className="mbi" />
                {t("nm.sectors")}
              </div>
              <div className="mtags">
                {n.sectors.map((s) => (
                  <span className="mtag nav" key={s}>
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}

          {related.length > 0 && (
            <div className="mblock">
              <div className="mblabel">
                <span className="mbi" />
                {t("nm.related")}
              </div>
              <div className="related">
                {related.map((r) => (
                  <div
                    className="relrow"
                    key={r.name}
                    onClick={() => r.profiled && openCountryFromNews(r.name)}
                  >
                    <span
                      className="hidot"
                      style={{ background: tintHex(r.name) }}
                    />
                    <span className="rrn">{r.name}</span>
                    <span className="rrs">{r.sub}</span>
                    <span className="rrgo">→</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mfoot">
            <button
              className={`mbtn ${isSaved ? "on" : ""}`}
              onClick={toggleSave}
            >
              {isSaved ? t("nm.saved") : t("nm.save")}
            </button>
            <button
              className={`mbtn prio ${isPrio ? "on" : ""}`}
              onClick={togglePrio}
            >
              {isPrio ? t("nm.flagged") : t("nm.flag")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
