import { useEffect, useState } from 'react'
import { BrowserRouter, Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Aperture, Archive, FolderPlus, Image, LayoutGrid, Search, Settings,
  Sparkles, Undo2, AlertTriangle, X, Sun, Moon, Home as HomeIcon, ArrowUpRight, Images
} from 'lucide-react'
import { apiFetch, mediaUrl } from './lib/api'
import './App.css'

const queryClient = new QueryClient()
const api = async (path: string, init?: RequestInit) => {
  const response = await apiFetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Request failed')
  return data
}

const nav = [
  { to: '/', label: 'Home', icon: HomeIcon },
  { to: '/library', label: 'All photos', icon: LayoutGrid },
  { to: '/duplicates', label: 'Duplicates', icon: Sparkles },
  { to: '/moments', label: 'Moments', icon: Aperture },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/reclaim', label: 'Reclaim', icon: Archive },
  { to: '/organise', label: 'Organise', icon: FolderPlus },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function Shell() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])
  return (
    <div className="app-shell">
      <aside className="rail" aria-label="Primary navigation">
        <div className="brand"><Sparkles size={23}/><span>lumos<span className="brand-dot">.</span></span></div>
        <a className="legacy-return" href="/">Return to gallery</a>
        <p className="nav-label">YOUR LIBRARY</p>
        <nav>
          {nav.map(({to, label, icon: Icon}) => (
            <NavLink key={to} to={to} end={to === '/'}><Icon size={18}/><span>{label}</span></NavLink>
          ))}
        </nav>
        <button className="icon-button theme-button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
          {theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}
        </button>
      </aside>
      <main><Routes>
        <Route path="/" element={<Home/>}/>
        <Route path="/library" element={<Library/>}/>
        <Route path="/duplicates" element={<Duplicates/>}/>
        <Route path="/moments" element={<Moments/>}/>
        <Route path="/search" element={<SearchPage/>}/>
        <Route path="/reclaim" element={<Reclaim/>}/>
        <Route path="/organise" element={<Organise/>}/>
        <Route path="/settings" element={<SettingsPage/>}/>
      </Routes></main>
    </div>
  )
}

function Loading({label='Loading'}:{label?:string}) { return <div className="loading"><span className="spinner"/>{label}</div> }
function ErrorState({error}:{error: Error}) { return <div className="empty error"><AlertTriangle/><span>{error.message}</span></div> }

type Photo = { id:number; filename:string; thumbUrl:string; capturedAt:string | null; category:string; important:boolean }
type Moment = { id:number; name:string; startedAt:string | null; photoIds:number[] }

function Home() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const photos = useQuery<Photo[]>({queryKey:['photos',''], queryFn:()=>api('/api/v1/photos')})
  const moments = useQuery<Moment[]>({queryKey:['moments'], queryFn:()=>api('/api/v1/moments')})
  const items = photos.data || []
  const [hour] = useState(() => new Date().getHours())
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  return <section className="home-page">
    <div className="home-top"><span>YOUR PERSONAL LIGHT TABLE</span><Link to="/settings">Library settings <ArrowUpRight size={15}/></Link></div>
    <div className="hero" style={items[0] ? {backgroundImage:`linear-gradient(90deg, rgba(11,11,13,.94) 0%, rgba(11,11,13,.64) 48%, rgba(11,11,13,.08) 100%), linear-gradient(0deg, #0b0b0d, transparent 48%), url(${mediaUrl(items[0].thumbUrl)})`} : undefined}>
      <div className="hero-content"><p className="hero-kicker"><Sparkles size={15}/> {greeting}</p><h1>Your world,<br/><em>in pictures.</em></h1><p className="hero-copy">A quieter place for your photographs, and all the stories they hold.</p>
        <form className="hero-search" onSubmit={e=>{e.preventDefault(); if(search.trim()) navigate(`/search?q=${encodeURIComponent(search.trim())}`)}}><Search size={19}/><input aria-label="Search photos" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search your photographs..."/><button type="submit" aria-label="Search"><ArrowUpRight size={18}/></button></form>
        <p className="hero-count"><Images size={15}/> {photos.isLoading ? 'Loading your library' : `${items.length} ${items.length === 1 ? 'photograph' : 'photographs'} in your library`}</p>
      </div>
    </div>
    {photos.isError ? <ErrorState error={photos.error as Error}/> : <>
      <div className="section-heading"><div><p className="eyebrow">A LITTLE LOOK BACK</p><h2>Recent photographs<span className="heading-dot">.</span></h2></div><Link to="/library">View all <ArrowUpRight size={15}/></Link></div>
      {photos.isLoading ? <Loading/> : items.length ? <div className="home-photos">{items.slice(0,6).map((photo)=><Link to="/library" className="home-photo" key={photo.id} aria-label={`View ${photo.filename} in library`}><img src={mediaUrl(photo.thumbUrl)} alt={photo.filename} loading="lazy"/><span>{photo.filename}</span></Link>)}</div> : <div className="home-empty"><Images size={24}/><div><h3>Your story starts here</h3><p>Add a photo folder in settings, then scan your library to see your photographs.</p></div><Link to="/settings">Add a folder <ArrowUpRight size={15}/></Link></div>}
      <div className="section-heading moments-heading"><div><p className="eyebrow">THE STORIES YOU KEEP</p><h2>Your moments<span className="heading-dot">.</span></h2></div><Link to="/moments">View moments <ArrowUpRight size={15}/></Link></div>
      {moments.data?.length ? <div className="home-moments">{moments.data.slice(0,3).map(moment=>{const cover=items.find(p=>moment.photoIds.includes(p.id));return <Link className="home-moment" to="/moments" key={moment.id}>{cover && <img src={mediaUrl(cover.thumbUrl)} alt="" loading="lazy"/>}<div><span>{moment.startedAt ? new Date(moment.startedAt).toLocaleDateString(undefined,{month:'long',year:'numeric'}) : 'A moment in time'}</span><h3>{moment.name}</h3><p>{moment.photoIds.length} photographs</p></div></Link>})}</div> : <p className="quiet-copy">Your moments will appear here after you scan your library.</p>}
    </>}
  </section>
}

function Library() {
  const qc = useQueryClient()
  const [selected, setSelected] = useState<any>(null)
  const [category, setCategory] = useState('')
  const photos = useQuery({queryKey:['photos',category], queryFn:()=>api(`/api/v1/photos${category ? `?category=${category}` : ''}`)})
  const scan = useMutation({mutationFn:()=>api('/api/v1/scan',{method:'POST'}), onSuccess:()=>qc.invalidateQueries({queryKey:['photos']})})
  const folders = useQuery({queryKey:['folders'], queryFn:()=>api('/api/v1/folders')})
  return (
    <section>
      <header className="page-header">
        <div><p className="eyebrow">Light table</p><h1>Library</h1></div>
        <button className="primary" onClick={()=>scan.mutate()} disabled={scan.isPending}><Aperture size={17}/>{scan.isPending?'Scanning':'Scan library'}</button>
      </header>
      {folders.isLoading ? <Loading/> : folders.isError ? <ErrorState error={folders.error as Error}/> :
        folders.data?.length === 0 ? <div className="empty"><FolderPlus/><h2>Add a photo folder</h2><p>Approve a folder before Lumos can scan it.</p><button onClick={()=>location.assign('/settings')}>Open settings</button></div> : null}
      <div className="toolbar">
        {['','Keep','Review','Archive','Duplicates'].map(value => <button key={value} className={category===value?'chip active':'chip'} onClick={()=>setCategory(value)}>{value||'All photos'}</button>)}
      </div>
      {photos.isLoading ? <Loading label="Loading library"/> : photos.isError ? <ErrorState error={photos.error as Error}/> :
        photos.data?.length ? <div className="photo-grid">{photos.data.map((p:any)=><button className="photo" key={p.id} onClick={()=>setSelected(p)} aria-label={`Open ${p.filename}`}>
          <img src={mediaUrl(p.thumbUrl)} alt={p.filename} loading="lazy"/><span className={`badge ${p.category.toLowerCase()}`}>{p.category}</span>
          {p.important && <span className="important" title="Important">Important</span>}
        </button>)}</div> : <div className="empty"><Image/><h2>No photos yet</h2><p>Approve a folder and run a scan.</p></div>}
      {selected && <Detail photo={selected} close={()=>setSelected(null)}/>}
    </section>
  )
}

function Detail({photo,close}:{photo:any,close:()=>void}) {
  const qc = useQueryClient()
  const detail = useQuery({queryKey:['photo',photo.id], queryFn:()=>api(`/api/v1/photos/${photo.id}`)})
  const patch = useMutation({mutationFn:(body:any)=>api(`/api/v1/photos/${photo.id}`,{method:'PATCH',body:JSON.stringify(body)}),onSuccess:()=>qc.invalidateQueries({queryKey:['photos']})})
  return <aside className="drawer" aria-label="Photo details">
    <div className="drawer-head"><h2>{photo.filename}</h2><button className="icon-button" onClick={close} aria-label="Close"><X size={18}/></button></div>
    <img className="drawer-image" src={mediaUrl(`/api/v1/photos/${photo.id}/image`)} alt={photo.filename}/>
    {detail.isLoading ? <Loading/> : detail.data && <div className="score-list">
      {Object.entries(detail.data.scores).map(([key,value])=> <div key={key}><span>{key}</span><strong>{Math.round(Number(value))}</strong></div>)}
    </div>}
    <label>Category<select value={detail.data?.category||photo.category} onChange={e=>patch.mutate({category:e.target.value})}>
      {['Keep','Review','Archive','Duplicates'].map(v=> <option key={v}>{v}</option>)}
    </select></label>
    <button onClick={()=>patch.mutate({important:!detail.data?.important})}>{detail.data?.important?'Remove important mark':'Mark important'}</button>
  </aside>
}

function Duplicates() {
  const groups = useQuery({queryKey:['groups'],queryFn:()=>api('/api/v1/groups')})
  const qc=useQueryClient()
  const pick=useMutation({mutationFn:(body:any)=>api(`/api/v1/groups/${body.id}`,{method:'PATCH',body:JSON.stringify({pickedId:body.photoId})}),onSuccess:()=>qc.invalidateQueries({queryKey:['groups']})})
  if(groups.isLoading)return <Loading/>
  if(groups.isError)return <ErrorState error={groups.error as Error}/>
  return <section><header className="page-header"><div><p className="eyebrow">SmartPick</p><h1>Duplicates</h1></div></header>
    {!groups.data?.length?<div className="empty"><Sparkles/><h2>No duplicate groups</h2><p>Run a scan to compare exact and near duplicates.</p></div>:
    <div className="compare-list">{groups.data.map((g:any)=><article className="compare" key={g.id}>
      {g.photos.map((p:any)=><div className={g.pickedId===p.id?'picked photo-compare':'photo-compare'} key={p.id}>
        <img src={mediaUrl(p.thumbUrl)} alt={p.filename}/><button onClick={()=>pick.mutate({id:g.id,photoId:p.id})}>Keep {p.filename}</button>
      </div>)}
    </article>)}</div>}
  </section>
}

function Moments(){
  const moments=useQuery({queryKey:['moments'],queryFn:()=>api('/api/v1/moments')})
  const qc=useQueryClient(); const rename=useMutation({mutationFn:(body:any)=>api(`/api/v1/moments/${body.id}`,{method:'PATCH',body:JSON.stringify({name:body.name})}),onSuccess:()=>qc.invalidateQueries({queryKey:['moments']})})
  if(moments.isLoading)return <Loading/>; if(moments.isError)return <ErrorState error={moments.error as Error}/>
  return <section><header className="page-header"><div><p className="eyebrow">Timeline</p><h1>Moments</h1></div></header>
    {!moments.data?.length?<div className="empty"><Aperture/><h2>No moments</h2><p>Moments appear after photos are scanned.</p></div>:
    <div className="moment-list">{moments.data.map((m:any)=><article key={m.id}><div><h2>{m.name}</h2><p>{m.startedAt} · {m.photoIds.length} photos · {Math.round(m.confidence*100)}% confidence</p></div><input aria-label={`Rename ${m.name}`} defaultValue={m.name} onBlur={e=>e.target.value!==m.name&&rename.mutate({id:m.id,name:e.target.value})}/></article>)}</div>}
  </section>
}

function SearchPage(){
  const initialQuery = new URLSearchParams(window.location.search).get('q') || ''
  const [query,setQuery]=useState(initialQuery); const [submitted,setSubmitted]=useState(initialQuery)
  const result=useQuery({queryKey:['search',submitted],queryFn:()=>api('/api/v1/search',{method:'POST',body:JSON.stringify({query:submitted})}),enabled:submitted!==''})
  return <section><header className="page-header"><div><p className="eyebrow">Find</p><h1>Search</h1></div></header>
    <form className="search-form" onSubmit={e=>{e.preventDefault();setSubmitted(query)}}><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by filename"/><button className="primary">Search</button></form>
    {!submitted?<div className="empty"><Search/><h2>Search the library</h2></div>:result.isLoading?<Loading/>:result.isError?<ErrorState error={result.error as Error}/>:
    result.data?.noGoodMatch?<div className="empty"><AlertTriangle/><h2>No good match</h2><p>Try another filename or date range.</p></div>:
    <div className="photo-grid">{result.data.matches.map((p:any)=><div className="photo" key={p.id}><img src={mediaUrl(p.thumbUrl)} alt={p.filename}/><span className="badge">{p.strength}</span></div>)}</div>}
  </section>
}

function Reclaim(){
  const result=useQuery({queryKey:['reclaim'],queryFn:()=>api('/api/v1/reclaim')})
  if(result.isLoading)return <Loading/>;if(result.isError)return <ErrorState error={result.error as Error}/>
  return <section><header className="page-header"><div><p className="eyebrow">Disk review</p><h1>Reclaim</h1></div></header>
    {!result.data?.length?<div className="empty"><Archive/><h2>Nothing to reclaim</h2><p>Duplicates, large files and low-quality photos will appear here.</p></div>:
    <div className="reclaim-list">{result.data.map((item:any)=><article key={item.id}><img src={mediaUrl(item.thumbUrl)} alt={item.filename}/><div><h2>{item.filename}</h2><p>{item.reason} · {(item.size/1048576).toFixed(1)} MB</p></div></article>)}</div>}
  </section>
}

function Organise(){
  const [operation,setOperation]=useState<any>(null);const [message,setMessage]=useState('')
  const folders=useQuery({queryKey:['folders'],queryFn:()=>api('/api/v1/folders')})
  const photos=useQuery({queryKey:['photos'],queryFn:()=>api('/api/v1/photos')})
  const qc=useQueryClient()
  const plan=useMutation({mutationFn:(items:any[])=>api('/api/v1/plan',{method:'POST',body:JSON.stringify({items})}),onSuccess:data=>setOperation(data)})
  const apply=useMutation({mutationFn:()=>api('/api/v1/apply',{method:'POST',body:JSON.stringify({operationId:operation.id})}),onSuccess:data=>{setMessage(`${data.moved} files moved. ${data.conflicts} conflicts.`);qc.invalidateQueries({queryKey:['photos']})}})
  const undo=useMutation({mutationFn:(id:number)=>api(`/api/v1/undo/${id}`,{method:'POST'}),onSuccess:data=>setMessage(`${data.restored} files restored. ${data.conflicts} conflicts.`)})
  const buildPlan=()=>{
    if(!folders.data?.length)return
    const root=folders.data[0].path
    const items=(photos.data||[]).filter((p:any)=>p.category==='Archive').map((p:any)=>({source:p.path,destination:`${root}\\Archive\\${p.filename}`}))
    plan.mutate(items)
  }
  return <section><header className="page-header"><div><p className="eyebrow">Safe move</p><h1>Organise</h1></div><button className="primary" onClick={buildPlan}>Dry run</button></header>
    {operation?<><p className="count">{operation.count} files proposed</p><div className="plan-table">{operation.items.map((i:any)=><div key={i.id}><span>{i.source}</span><strong>{i.destination||'Removed row'}</strong><em>{i.reason}</em></div>)}</div>
    <div className="action-row"><button className="primary" onClick={()=>apply.mutate()} disabled={apply.isPending}>Move {operation.count} files</button>{apply.isSuccess&&<button onClick={()=>undo.mutate(operation.id)}><Undo2 size={16}/>Undo</button>}</div></>:<div className="empty"><FolderPlus/><h2>Review a move plan</h2><p>A dry run lists archive photos before any file operation.</p></div>}
    {message&&<div className="notice">{message}</div>}
  </section>
}

function SettingsPage(){
  const qc=useQueryClient();const settings=useQuery({queryKey:['settings'],queryFn:()=>api('/api/v1/settings')})
  const save=useMutation({mutationFn:(body:any)=>api('/api/v1/settings',{method:'PUT',body:JSON.stringify(body)}),onSuccess:()=>qc.invalidateQueries({queryKey:['settings']})})
  const browse=useQuery({queryKey:['browse',''],queryFn:()=>api('/api/v1/fs/browse')})
  const folders=useQuery({queryKey:['folders'],queryFn:()=>api('/api/v1/folders')})
  const add=useMutation({mutationFn:(path:string)=>api('/api/v1/folders',{method:'POST',body:JSON.stringify({path})}),onSuccess:()=>{qc.invalidateQueries({queryKey:['folders']});qc.invalidateQueries({queryKey:['browse']})}})
  const remove=useMutation({mutationFn:(id:number)=>api(`/api/v1/folders/${id}`,{method:'DELETE'}),onSuccess:()=>qc.invalidateQueries({queryKey:['folders']})})
  if(settings.isLoading||browse.isLoading||folders.isLoading)return <Loading/>
  return <section><header className="page-header"><div><p className="eyebrow">Preferences</p><h1>Settings</h1></div></header>
    <div className="settings-grid"><article><h2>Folders</h2>
      <div className="folder-list">{folders.data?.map((f:any)=><div key={f.id}><span>{f.path}</span><button onClick={()=>remove.mutate(f.id)}>Remove</button></div>)}</div>
      <p className="path">{browse.data?.path}</p>
      {browse.data?.entries?.filter((e:any)=>e.directory).slice(0,12).map((e:any)=><button className="folder-row" key={e.path} onClick={()=>add.mutate(e.path)}><FolderPlus size={16}/>{e.name}</button>)}
    </article><article><h2>Thresholds</h2>
      <label>Archive threshold<input type="number" defaultValue={settings.data.archiveThreshold} onBlur={e=>save.mutate({archiveThreshold:Number(e.target.value)})}/></label>
      <label>Review margin<input type="number" defaultValue={settings.data.reviewMargin} onBlur={e=>save.mutate({reviewMargin:Number(e.target.value)})}/></label>
    </article></div>
  </section>
}

export default function LegacyApp(){
  return <QueryClientProvider client={queryClient}><BrowserRouter><Shell/></BrowserRouter></QueryClientProvider>
}
