import { Link } from 'react-router-dom'
import { Empty, ErrorBox, PlaceCard, Spinner } from '../components/ui.jsx'
import { useFetch } from '../lib/hooks.js'

export default function Saved() {
  const { data, loading, error, reload } = useFetch('/favourites')
  if (loading) return <Spinner />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  return (
    <div>
      <h1 className="page-title">Saved places</h1>
      {data.results.length === 0
        ? <Empty icon="♡" title="No favourites yet">Tap the heart on any place to save it here. <Link to="/">Explore places</Link></Empty>
        : <div className="grid">{data.results.map((f) => <PlaceCard key={f.id} place={f.place} />)}</div>}
    </div>
  )
}
