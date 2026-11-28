import { CalendarClock, ChevronDown, House, TrainFront } from 'lucide-react';
import { choices, type Action, type Profile } from './air.ts';
import { transitDirections } from './transport.ts';

const fields = {
  household: 'Household',
  schedule: 'Schedule',
  activity: 'Activity time (IST)',
  commute: 'Commute',
  purifier: 'Indoor setup',
} satisfies Record<keyof Profile, string>;

const categories = {
  outdoor: { icon: CalendarClock, name: 'Outdoor routine', title: 'WHO exposure guidance', url: 'https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication' },
  indoor: { icon: House, name: 'Indoor air', title: 'EPA indoor air cleaning guidance', url: 'https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home' },
  travel: { icon: TrainFront, name: 'Greener travel', title: 'Delhi Metro route planning', url: 'https://delhimetrorail.com/' },
};

export function DailyPlan({ locationName, profile, actions, onProfileChange }: {
  locationName: string;
  profile: Profile;
  actions: Action[];
  onProfileChange: (profile: Profile) => void;
}) {
  return (
    <section id="plan" className="section" aria-labelledby="plan-title">
      <div className="section-head">
        <div>
          <div className="overline"><CalendarClock size={15} /> DAILY ROUTINE</div>
          <h2 id="plan-title">Your plan for today</h2>
        </div>
      </div>
      <div className="profile card">
        {(Object.keys(fields) as (keyof Profile)[]).map((field) => (
          <label key={field}>
            <span>{fields[field]}</span>
            <div className="select-wrap">
              <select value={profile[field]} onChange={(event) => {
                const choice = choices[field][event.currentTarget.selectedIndex];
                if (choice) onProfileChange({ ...profile, [field]: choice });
              }}>
                {choices[field].map((option) => <option key={option}>{option}</option>)}
              </select>
              <ChevronDown size={15} />
            </div>
          </label>
        ))}
      </div>
      <div className="actions" aria-live="polite">
        {actions.map((action) => {
          const { icon: Icon, name, title, url } = categories[action.id];
          return (
            <article className="action card" key={action.id}>
              <div className="action-kind"><Icon size={20} />{name}</div>
              <h3>{action.title}</h3>
              <p>{action.body}</p>
              {action.id === 'travel' && (
                <p className="plan-link">
                  <a href={transitDirections(locationName)} target="_blank" rel="noopener noreferrer">
                    Plan a transit trip in Google Maps<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </p>
              )}
              <details>
                <summary>Impact and alternatives</summary>
                <p>{action.impact}</p>
                <p>{action.alternative}</p>
                <p><a href={url}>{title}</a></p>
              </details>
            </article>
          );
        })}
      </div>
    </section>
  );
}
