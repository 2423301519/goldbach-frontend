import { tr } from '../../js/config.mjs'
import { Navigation } from '../../components/Navigation'
import { CommunityBand } from '../../components/WebContent'
import { DeskTitle } from './DeskTitle'

export function TwinPreview({ profile, site }) {
  return (
    <>
      <Navigation title={profile.title} formula={profile.formula} />
      <main className="shell problem-directory" id="main">
        {profile.formula && <span className="problem-formula">{profile.formula}</span>}
        <h1>
          <DeskTitle title={profile.title} />
        </h1>
        <p>
          {profile.question} {profile.examples}
        </p>
        <section>
          <h2>{profile.history}</h2>
          <p>
            {profile.chen}{' '}
            <a href="https://doi.org/10.1142/9789812776600_0021">{tr('陈景润原论文', 'Chen’s paper')}</a>
          </p>
          <p>
            {profile.zhang}{' '}
            <a href="https://doi.org/10.4007/annals.2014.179.3.7">{tr('张益唐原论文', 'Zhang’s paper')}</a>
          </p>
        </section>
        <section>
          <h2>{profile.status}</h2>
          <p>{profile.route}</p>
          <a href="https://github.com/CGandGameEngineLearner/goldbach-proofs/pull/2388">{profile.proposal}</a>
        </section>
      </main>
      <CommunityBand site={site} />
    </>
  )
}
