import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HashRouter, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, FolderPlus, Heart, Home, ImagePlus, Images, LayoutGrid, Plus, RotateCcw, Search, Settings2, Sparkles, Trash2, Upload, X, ZoomIn, ZoomOut, Download, Maximize, SlidersHorizontal, CalendarDays } from 'lucide-react'
import LegacyApp from './LegacyApp'
import { apiFetch, mediaUrl } from './lib/api'
import './gallery.css'

type Photo = { id:number; filename:string; size:number; width:number | null; height:number | null; capturedAt:string | null; modifiedAt:number; category:string; sharpness:number; sha256:string | null; favourite:boolean; trashed:boolean; thumbUrl:string; imageUrl:string; downloadUrl:string }
type Album = { id:number; name:string; description:string; coverId:number | null; photoIds:number[]; createdAt:string }
type Modal = { kind:'album'; album?:Album } | { kind:'add'; ids:number[] } | { kind:'trash'; ids:number[] } | { kind:'deleteAlbum'; album:Album } | null

const client = new QueryClient()
async function api<T>(path:string, init?:RequestInit):Promise<T> {
  const response = await apiFetch(`/api/v1${path}`, init)
  const data = await response.json().catch(()=>({}))
  if (!response.ok) throw new Error(data.message || data.detail || 'Something went wrong')
  return data as T
}
const json = (method:string, body:unknown):RequestInit => ({method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)})
const dateOf = (p:Photo) => {
  if (p.capturedAt) {
    const normal = p.capturedAt.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T')
    const date = new Date(normal)
    if (!Number.isNaN(date.getTime())) return date
  }
  return new Date(p.modifiedAt * 1000)
}
const monthOf = (p:Photo) => dateOf(p).toLocaleDateString(undefined,{month:'long',year:'numeric'})
const bytes = (n:number) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1,Math.round(n / 1024))} KB`

function AppShell() {
  const qc = useQueryClient(), navigate = useNavigate()
  const photosQuery = useQuery({
    queryKey:['gallery'],
    queryFn:async ()=>{
      const items = await api<Photo[]>('/gallery/photos')
      return items.map((p)=>({
        ...p,
        thumbUrl: mediaUrl(p.thumbUrl),
        imageUrl: mediaUrl(p.imageUrl),
        downloadUrl: mediaUrl(p.downloadUrl),
      }))
    },
  })
  const albumsQuery = useQuery({queryKey:['albums'],queryFn:()=>api<Album[]>('/gallery/collections')})
  const photos = useMemo(()=>photosQuery.data || [],[photosQuery.data])
  const albums = useMemo(()=>albumsQuery.data || [],[albumsQuery.data])
  const active = useMemo(()=>photos.filter(p=>!p.trashed).sort((a,b)=>dateOf(b).getTime()-dateOf(a).getTime()),[photos])
  const [modal,setModal] = useState<Modal>(null), [viewer,setViewer] = useState<number | null>(null)
  const [viewerList,setViewerList] = useState<Photo[]>([]), [searchOpen,setSearchOpen] = useState(false), [query,setQuery] = useState('')
  const [notice,setNotice] = useState(''), [uploading,setUploading] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const refresh = useCallback(()=>{void qc.invalidateQueries({queryKey:['gallery']});void qc.invalidateQueries({queryKey:['albums']})},[qc])
  const notify = (message:string) => {setNotice(message); window.setTimeout(()=>setNotice(''),4500)}
  const change = useMutation({mutationFn:(body:{ids:number[];favourite?:boolean;trashed?:boolean})=>api('/gallery/photos',json('PATCH',body)),onSuccess:()=>refresh(),onError:(e:Error)=>notify(e.message)})
  const openPhoto = (photo:Photo, list:Photo[]) => {setViewerList(list);setViewer(photo.id)}
  const upload = async (files:FileList | null) => {
    if (!files?.length) return
    setUploading(true); let done = 0; const failures:string[] = []
    for (const file of Array.from(files)) {
      try {await api('/gallery/import',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-File-Modified':String(file.lastModified)},body:file});done++}
      catch (error) {failures.push(`${file.name}: ${error instanceof Error ? error.message : 'Import failed'}`)}
    }
    refresh(); setUploading(false); if(fileInput.current) fileInput.current.value = ''
    notify(`${done} ${done === 1 ? 'photo' : 'photos'} imported.${failures.length ? ` ${failures.join('; ')}` : ''}`)
  }
  useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='k'){e.preventDefault();setSearchOpen(true)}};window.addEventListener('keydown',handle);return()=>window.removeEventListener('keydown',handle)},[])
  const openSearch = (value='') => {setQuery(value);setSearchOpen(true)}
  const current = viewerList.find(p=>p.id===viewer)
  return <div className="lumos-app">
    <aside className="sidebar"><button className="logo" onClick={()=>navigate('/')} aria-label="Lumos home"><Sparkles/><span>lumos<span className="logo-dot">.</span></span></button><div className="sidebar-label">LIBRARY</div>
      <nav className="main-nav">{[{to:'/',name:'Home',icon:Home},{to:'/photos',name:'All photos',icon:LayoutGrid},{to:'/moments',name:'Moments',icon:CalendarDays},{to:'/collections',name:'Collections',icon:Images},{to:'/favourites',name:'Favourites',icon:Heart},{to:'/cleanup',name:'Smart cleanup',icon:Sparkles},{to:'/trash',name:'Recently deleted',icon:Trash2}].map(({to,name,icon:Icon})=><NavLink key={to} to={to} end={to==='/'}><Icon size={18}/><span>{name}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="library-summary"><span>YOUR LIBRARY</span><strong>{active.length} photographs</strong><small>Stored on this device</small></div><button className="sidebar-create" onClick={()=>setModal({kind:'album'})}><Plus size={17}/> Create collection</button><a className="advanced-link" href="/?legacy=1"><Settings2 size={17}/> Advanced culling</a></div>
    </aside>
    <div className="content"><header className="topbar"><div className="mobile-logo"><Sparkles size={19}/> lumos<span>.</span></div><span className="topbar-caption">A PLACE FOR YOUR MEMORIES</span><div className="top-actions"><button className="search-trigger" onClick={()=>openSearch()}><Search size={17}/><span>Search your library</span><kbd>Ctrl K</kbd></button><button className="button accent" onClick={()=>fileInput.current?.click()} disabled={uploading}><Upload size={16}/><span>{uploading?'Importing...':'Add photos'}</span></button></div></header>
      <input ref={fileInput} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/heic,.heic" multiple onChange={e=>void upload(e.target.files)}/>
      {photosQuery.isError ? <div className="error-box">Could not load your library: {(photosQuery.error as Error).message} <button onClick={()=>void photosQuery.refetch()}>Try again</button></div> : photosQuery.isLoading ? <div className="page-loading">Opening your library...</div> : <Routes>
        <Route path="/" element={<HomePage photos={active} albums={albums} openPhoto={openPhoto} openSearch={openSearch} importPhotos={()=>fileInput.current?.click()}/>}/>
        <Route path="/photos" element={<GalleryPage title="All photos" eyebrow="YOUR LIBRARY" photos={active} openPhoto={openPhoto} onAdd={ids=>setModal({kind:'add',ids})} onTrash={ids=>setModal({kind:'trash',ids})} onFavourite={(ids,value)=>change.mutate({ids,favourite:value})}/>}/>
        <Route path="/favourites" element={<GalleryPage title="Favourites" eyebrow="THE ONES YOU LOVE" photos={active.filter(p=>p.favourite)} openPhoto={openPhoto} onAdd={ids=>setModal({kind:'add',ids})} onTrash={ids=>setModal({kind:'trash',ids})} onFavourite={(ids,value)=>change.mutate({ids,favourite:value})}/>}/>
        <Route path="/trash" element={<GalleryPage title="Recently deleted" eyebrow="A SECOND CHANCE" photos={photos.filter(p=>p.trashed)} openPhoto={openPhoto} trash onRestore={ids=>change.mutate({ids,trashed:false})}/>}/>
        <Route path="/moments" element={<MomentsPage photos={active} openPhoto={openPhoto}/>}/>
        <Route path="/cleanup" element={<CleanupPage photos={active} openPhoto={openPhoto} onTrash={ids=>setModal({kind:'trash',ids})}/>}/>
        <Route path="/collections" element={<CollectionsPage photos={active} albums={albums} create={()=>setModal({kind:'album'})}/>}/>
        <Route path="/collections/:id" element={<AlbumPage photos={active} albums={albums} openPhoto={openPhoto} edit={album=>setModal({kind:'album',album})} remove={album=>setModal({kind:'deleteAlbum',album})} refresh={refresh} notify={notify}/>}/>
      </Routes>}
    </div>
    <nav className="mobile-nav" aria-label="Mobile navigation">{[{to:'/',name:'Home',icon:Home},{to:'/photos',name:'Photos',icon:LayoutGrid},{to:'/moments',name:'Moments',icon:CalendarDays},{to:'/collections',name:'Albums',icon:Images},{to:'/favourites',name:'Favourites',icon:Heart},{to:'/cleanup',name:'Cleanup',icon:Sparkles},{to:'/trash',name:'Deleted',icon:Trash2}].map(({to,name,icon:Icon})=><NavLink to={to} key={to} end={to==='/'}><Icon size={19}/><span>{name}</span></NavLink>)}</nav>
    {modal && <ModalView modal={modal} albums={albums} close={()=>setModal(null)} refresh={refresh} notify={notify} change={body=>change.mutateAsync(body).then(()=>undefined)}/>}
    {searchOpen && <SearchOverlay photos={active} albums={albums} value={query} setValue={setQuery} close={()=>setSearchOpen(false)} openPhoto={photo=>{setSearchOpen(false);openPhoto(photo,active)}} navigate={id=>{setSearchOpen(false);navigate(`/collections/${id}`)}}/>}
    {current && <Viewer photo={photos.find(p=>p.id===current.id) || current} list={viewerList} keyboardEnabled={!modal} close={()=>setViewer(null)} setPhoto={setViewer} favourite={()=>change.mutate({ids:[current.id],favourite:!(photos.find(p=>p.id===current.id)?.favourite ?? current.favourite)})} add={()=>setModal({kind:'add',ids:[current.id]})} trash={()=>{setViewer(null);if(current.trashed){change.mutate({ids:[current.id],trashed:false})}else{setModal({kind:'trash',ids:[current.id]})}}}/>}
    {notice && <div role="status" className="toast">{notice}</div>}
  </div>
}

function HomePage({photos,albums,openPhoto,openSearch,importPhotos}:{photos:Photo[];albums:Album[];openPhoto:(p:Photo,list:Photo[])=>void;openSearch:(s?:string)=>void;importPhotos:()=>void}) {
  const navigate=useNavigate(), [hour]=useState(()=>new Date().getHours()), cover=photos[0]
  const moments = useMemo(()=>groupPhotos(photos),[photos])
  return <div className="page home-page"><div className="hero-frame" style={cover?{backgroundImage:`linear-gradient(90deg,rgba(7,7,8,.96),rgba(7,7,8,.6) 50%,rgba(7,7,8,.15)),linear-gradient(0deg,#0b0b0d,transparent 55%),url(${cover.imageUrl})`}:undefined}>
    <div className="hero-content"><p className="hero-kicker"><Sparkles size={14}/> {hour<12?'Good morning':hour<17?'Good afternoon':'Good evening'}</p><h1>Your world,<br/><em>in pictures.</em></h1><p>Every photograph has a story. Let’s find yours.</p><button className="hero-search" onClick={()=>openSearch()}><Search size={19}/><span>Search your memories...</span><span className="search-arrow"><ArrowRight size={17}/></span></button><div className="hero-meta"><span className="meta-icon"><Images size={15}/></span><strong>{photos.length}</strong> photographs in your library</div></div>
  </div>
  <div className="section-title"><div><p className="eyebrow">YOUR LIBRARY, AT A GLANCE</p><h2>Recently added<span>.</span></h2></div><button className="text-link" onClick={()=>navigate('/photos')}>View all <ArrowRight size={15}/></button></div>
  {photos.length ? <div className="recent-grid">{photos.slice(0,6).map(p=><button className="recent-photo" key={p.id} onClick={()=>openPhoto(p,photos)} aria-label={`Open ${p.filename}`}><img src={p.thumbUrl} alt={p.filename} loading="lazy"/><span>{p.filename}</span></button>)}</div> : <Empty icon={<ImagePlus/>} title="Your story starts here" text="Add your photographs to begin building your private gallery." action={<button className="button accent" onClick={importPhotos}><Plus size={16}/> Add photos</button>}/>}
  <div className="section-title"><div><p className="eyebrow">THE STORIES YOU KEEP</p><h2>Your moments<span>.</span></h2></div><button className="text-link" onClick={()=>navigate('/moments')}>View moments <ArrowRight size={15}/></button></div>
  {moments.length ? <div className="moment-cards">{moments.slice(0,3).map(([name,items])=><button key={name} className="moment-card" onClick={()=>navigate('/moments')}><img src={items[0].thumbUrl} alt=""/><div><span>A MOMENT IN TIME</span><h3>{name}</h3><p>{items.length} photographs</p></div></button>)}</div> : <p className="quiet">Moments will appear as you add photographs.</p>}
  <div className="home-footer"><Sparkles size={18}/><div><strong>Made for your memories.</strong><p>Your library stays on this device, ready whenever you are.</p></div><button className="text-link" onClick={()=>navigate('/collections')}>{albums.length} collections <ArrowRight size={15}/></button></div></div>
}

function groupPhotos(photos:Photo[]):[string,Photo[]][] {const groups = new Map<string,Photo[]>(); for(const p of photos){const key=monthOf(p);groups.set(key,[...(groups.get(key)||[]),p])}return [...groups.entries()]}
function Empty({icon,title,text,action}:{icon:React.ReactNode;title:string;text:string;action?:React.ReactNode}) {return <div className="empty-gallery"><div className="empty-icon">{icon}</div><h3>{title}</h3><p>{text}</p>{action}</div>}

function CleanupPage({photos,openPhoto,onTrash}:{photos:Photo[];openPhoto:(p:Photo,list:Photo[])=>void;onTrash:(ids:number[])=>void}) {
  const [selected,setSelected]=useState<number[]>([])
  const groups=useMemo(()=>{const hashes=new Map<string,Photo[]>();for(const photo of photos){if(photo.sha256)hashes.set(photo.sha256,[...(hashes.get(photo.sha256)||[]),photo])}return [...hashes.values()].filter(group=>group.length>1)},[photos])
  return <div className="page"><div className="page-heading"><div><p className="eyebrow">A LITTLE MORE ROOM</p><h1>Smart cleanup<span>.</span></h1><p>Review exact copies before choosing what to hide. Nothing is removed automatically.</p></div>{selected.length>0&&<button className="button" onClick={()=>{onTrash(selected);setSelected([])}}><Trash2 size={16}/> Move {selected.length} selected</button>}</div>
    <div className="cleanup-intro"><Sparkles size={20}/><div><strong>{groups.length} exact duplicate {groups.length===1?'group':'groups'}</strong><p>Matched by file content. Originals stay on disk when moved to recently deleted.</p></div></div>
    {groups.length?<div className="cleanup-groups">{groups.map(group=><section key={group[0].sha256}><div className="timeline-heading"><div><p className="eyebrow">EXACT MATCH</p><h2>{group.length} copies</h2></div><span>{bytes(group[0].size)} each</span></div><div className="cleanup-photos">{group.map(p=><div key={p.id}><button className="cleanup-image" onClick={()=>openPhoto(p,group)}><img src={p.thumbUrl} alt={p.filename}/></button><label><input type="checkbox" checked={selected.includes(p.id)} onChange={()=>setSelected(s=>s.includes(p.id)?s.filter(id=>id!==p.id):[...s,p.id])}/><span>{p.filename}</span></label></div>)}</div></section>)}</div>:<Empty icon={<Sparkles/>} title="No exact copies found" text="Add or scan photographs to check them for identical files."/>}</div>
}

function GalleryPage({title,eyebrow,photos,openPhoto,onAdd,onTrash,onFavourite,trash,onRestore}:{title:string;eyebrow:string;photos:Photo[];openPhoto:(p:Photo,list:Photo[])=>void;onAdd?:(ids:number[])=>void;onTrash?:(ids:number[])=>void;onFavourite?:(ids:number[],value:boolean)=>void;trash?:boolean;onRestore?:(ids:number[])=>void}) {
  const [sort,setSort]=useState('newest'), [selected,setSelected]=useState<number[]>([]), [density,setDensity]=useState(false)
  const sorted=useMemo(()=>[...photos].sort((a,b)=>sort==='name'?a.filename.localeCompare(b.filename):sort==='size'?b.size-a.size:sort==='oldest'?dateOf(a).getTime()-dateOf(b).getTime():dateOf(b).getTime()-dateOf(a).getTime()),[photos,sort])
  const toggle=(id:number)=>setSelected(s=>s.includes(id)?s.filter(x=>x!==id):[...s,id])
  return <div className="page"><div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}<span>.</span></h1><p>{photos.length} {photos.length===1?'photograph':'photographs'}{trash?' · Items here can be restored at any time.':''}</p></div></div>
    <div className="gallery-toolbar"><div>{selected.length ? <><span className="selection-count">{selected.length} selected</span><button onClick={()=>setSelected([])}>Clear</button>{trash?<button onClick={()=>{onRestore?.(selected);setSelected([])}}><RotateCcw size={15}/> Restore</button>:<><button onClick={()=>onAdd?.(selected)}><FolderPlus size={15}/> Add to collection</button><button onClick={()=>onFavourite?.(selected,true)}><Heart size={15}/> Favourite</button><button onClick={()=>{onTrash?.(selected);setSelected([])}}><Trash2 size={15}/> Move to recently deleted</button></>}</>:<><span className="toolbar-label">YOUR PHOTOGRAPHS</span><button onClick={()=>setSelected(sorted.map(p=>p.id))} disabled={!sorted.length}>Select all</button></>}</div><div><label className="sort-label"><SlidersHorizontal size={16}/><span className="visually-hidden">Sort photos</span><select value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name</option><option value="size">Largest first</option></select></label><button className="density-button" onClick={()=>setDensity(!density)} aria-label="Toggle grid density"><LayoutGrid size={17}/></button></div></div>
    {sorted.length?<div className={`masonry ${density?'dense':''}`}>{sorted.map(p=><div className={`gallery-tile ${selected.includes(p.id)?'is-selected':''}`} key={p.id}><button className="tile-image" onClick={()=>openPhoto(p,sorted)} aria-label={`Open ${p.filename}`}><img src={p.thumbUrl} alt={p.filename} loading="lazy"/><span className="tile-caption">{p.filename}</span></button><button className="tile-select" aria-label={`${selected.includes(p.id)?'Deselect':'Select'} ${p.filename}`} onClick={()=>toggle(p.id)}>{selected.includes(p.id)&&<Check size={14}/>}</button>{!trash && <button className={`tile-heart ${p.favourite?'is-favourite':''}`} aria-label={`${p.favourite?'Remove from':'Add to'} favourites`} onClick={()=>onFavourite?.([p.id],!p.favourite)}><Heart size={17} fill={p.favourite?'currentColor':'none'}/></button>}</div>)}</div>:<Empty icon={<Images/>} title="Nothing here yet" text={trash?'Photographs moved here can be restored.':'Your photographs will appear here once added.'}/>}
  </div>
}

function MomentsPage({photos,openPhoto}:{photos:Photo[];openPhoto:(p:Photo,list:Photo[])=>void}) {
  const [filter,setFilter]=useState(''), groups=groupPhotos(photos).filter(([name])=>name.toLowerCase().includes(filter.toLowerCase()))
  return <div className="page"><div className="page-heading"><div><p className="eyebrow">YOUR STORY, CHAPTER BY CHAPTER</p><h1>Moments<span>.</span></h1><p>A timeline of your photographs, grouped by month.</p></div></div><div className="inline-search"><Search size={17}/><input placeholder="Find a month or year" value={filter} onChange={e=>setFilter(e.target.value)}/></div>
    {groups.length?<div className="timeline">{groups.map(([name,items])=><section key={name}><div className="timeline-heading"><div><p className="eyebrow">A MOMENT IN TIME</p><h2>{name}</h2></div><span>{items.length} photographs</span></div><div className="timeline-photos">{items.slice(0,5).map(p=><button key={p.id} onClick={()=>openPhoto(p,items)} aria-label={`Open ${p.filename}`}><img src={p.thumbUrl} alt={p.filename} loading="lazy"/></button>)}</div>{items.length>5&&<button className="text-link" onClick={()=>openPhoto(items[5],items)}>Explore all {items.length} photographs <ArrowRight size={15}/></button>}</section>)}</div>:<Empty icon={<CalendarDays/>} title="No moments found" text="Add photographs or try another month."/>}</div>
}

function CollectionsPage({photos,albums,create}:{photos:Photo[];albums:Album[];create:()=>void}) {
  const navigate=useNavigate()
  return <div className="page"><div className="page-heading"><div><p className="eyebrow">CURATED BY YOU</p><h1>Collections<span>.</span></h1><p>Gather the photographs that belong together.</p></div><button className="button accent" onClick={create}><Plus size={17}/> New collection</button></div>
    {albums.length?<div className="album-grid">{albums.map(album=>{const members=photos.filter(p=>album.photoIds.includes(p.id)),cover=members.find(p=>p.id===album.coverId)||members[0];return <button key={album.id} className="album-card" onClick={()=>navigate(`/collections/${album.id}`)}><div className="album-cover">{cover?<img src={cover.thumbUrl} alt=""/>:<Images size={28}/>}<span>{members.length} photos</span></div><h2>{album.name}</h2><p>{album.description || 'A collection of your photographs'}</p></button>})}</div>:<Empty icon={<Images/>} title="Make it yours" text="Create a collection for the photographs you love." action={<button className="button accent" onClick={create}><Plus size={16}/> Create collection</button>}/>}</div>
}

function AlbumPage({photos,albums,openPhoto,edit,remove,refresh,notify}:{photos:Photo[];albums:Album[];openPhoto:(p:Photo,list:Photo[])=>void;edit:(a:Album)=>void;remove:(a:Album)=>void;refresh:()=>void;notify:(s:string)=>void}) {
  const {id}=useParams(), navigate=useNavigate(), album=albums.find(a=>a.id===Number(id))
  if(!album)return <div className="page"><Empty icon={<Images/>} title="Collection not found" text="It may have been removed." action={<button className="button" onClick={()=>navigate('/collections')}>Back to collections</button>}/></div>
  const members=photos.filter(p=>album.photoIds.includes(p.id))
  const removePhoto=async(photoId:number)=>{try{await api(`/gallery/collections/${album.id}/photos/${photoId}`,{method:'DELETE'});refresh();notify('Photograph removed from collection.')}catch(e){notify((e as Error).message)}}
  const setCover=async(photoId:number)=>{try{await api(`/gallery/collections/${album.id}`,json('PUT',{name:album.name,description:album.description,cover_id:photoId}));refresh();notify('Collection cover updated.')}catch(e){notify((e as Error).message)}}
  return <div className="page"><button className="back-link" onClick={()=>navigate('/collections')}><ArrowLeft size={16}/> Collections</button><div className="page-heading"><div><p className="eyebrow">YOUR COLLECTION</p><h1>{album.name}<span>.</span></h1><p>{album.description || `${members.length} photographs`}</p></div><div className="row-actions"><button className="button" onClick={()=>edit(album)}>Edit</button><button className="button" onClick={()=>remove(album)}><Trash2 size={15}/> Delete collection</button></div></div>
    {members.length?<div className="masonry">{members.map(p=><div className="gallery-tile album-tile" key={p.id}><button className="tile-image" onClick={()=>openPhoto(p,members)}><img src={p.thumbUrl} alt={p.filename}/><span className="tile-caption">{p.filename}</span></button><div className="album-tile-actions"><button onClick={()=>void setCover(p.id)}>{album.coverId===p.id?'Cover':'Set cover'}</button><button onClick={()=>void removePhoto(p.id)}>Remove</button></div></div>)}</div>:<Empty icon={<Images/>} title="An empty collection" text="Select photos in your library and add them to this collection." action={<button className="button" onClick={()=>navigate('/photos')}>Browse photos</button>}/>}</div>
}

function ModalView({modal,albums,close,refresh,notify,change}:{modal:Exclude<Modal,null>;albums:Album[];close:()=>void;refresh:()=>void;notify:(s:string)=>void;change:(body:{ids:number[];trashed:boolean})=>Promise<void>}) {
  const initial=modal.kind==='album'?modal.album:undefined
  const [name,setName]=useState(initial?.name||''), [description,setDescription]=useState(initial?.description||''), [busy,setBusy]=useState(false)
  const perform=async(action:()=>Promise<unknown>,message:string)=>{setBusy(true);try{await action();refresh();close();notify(message)}catch(e){notify((e as Error).message)}finally{setBusy(false)}}
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[close])
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-header"><p className="eyebrow">LUMOS</p><button className="icon-control" onClick={close} aria-label="Close dialog"><X size={19}/></button></div>
    {modal.kind==='album' && <form onSubmit={e=>{e.preventDefault();void perform(()=>api(initial?`/gallery/collections/${initial.id}`:'/gallery/collections',json(initial?'PUT':'POST',{name,description,cover_id:initial?.coverId||null})),initial?'Collection updated.':'Collection created.')}}><h2 id="dialog-title">{initial?'Edit collection':'A new collection'}</h2><p>Give your photographs a place to belong.</p><label>Collection name<input autoFocus required maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Summer by the sea"/></label><label>Description <span>Optional</span><textarea maxLength={1000} value={description} onChange={e=>setDescription(e.target.value)} placeholder="A few words about this collection"/></label><div className="dialog-actions"><button type="button" className="button" onClick={close}>Cancel</button><button className="button accent" disabled={busy||!name.trim()}>{initial?'Save changes':'Create collection'}</button></div></form>}
    {modal.kind==='add' && <><h2 id="dialog-title">Add to collection</h2><p>Choose a home for {modal.ids.length} {modal.ids.length===1?'photograph':'photographs'}.</p><div className="choose-album">{albums.map(a=><button key={a.id} disabled={busy} onClick={()=>void perform(()=>api(`/gallery/collections/${a.id}/photos`,json('POST',{photo_ids:modal.ids})),`Added to ${a.name}.`)}><Images size={18}/><span><strong>{a.name}</strong><small>{a.photoIds.length} photographs</small></span><Plus size={17}/></button>)}</div>{!albums.length&&<p>Create a collection first from the Collections page.</p>}<div className="dialog-actions"><button className="button" onClick={close}>Close</button></div></>}
    {modal.kind==='trash' && <><h2 id="dialog-title">Move to recently deleted?</h2><p>{modal.ids.length} {modal.ids.length===1?'photograph will':'photographs will'} be hidden from your library. You can restore them later. Original files are not deleted.</p><div className="dialog-actions"><button className="button" onClick={close}>Cancel</button><button className="button danger" disabled={busy} onClick={()=>void perform(()=>change({ids:modal.ids,trashed:true}),'Moved to recently deleted.')}>Move photographs</button></div></>}
    {modal.kind==='deleteAlbum' && <><h2 id="dialog-title">Delete this collection?</h2><p>“{modal.album.name}” will be removed. Its photographs will remain in your library.</p><div className="dialog-actions"><button className="button" onClick={close}>Cancel</button><button className="button danger" disabled={busy} onClick={()=>void perform(()=>api(`/gallery/collections/${modal.album.id}`,{method:'DELETE'}),'Collection deleted.')}>Delete collection</button></div></>}
  </div></div>
}

function SearchOverlay({photos,albums,value,setValue,close,openPhoto,navigate}:{photos:Photo[];albums:Album[];value:string;setValue:(v:string)=>void;close:()=>void;openPhoto:(p:Photo)=>void;navigate:(id:number)=>void}) {
  const term=value.trim().toLowerCase(), matches=term?photos.filter(p=>`${p.filename} ${monthOf(p)}`.toLowerCase().includes(term)).slice(0,12):[], albumMatches=term?albums.filter(a=>`${a.name} ${a.description}`.toLowerCase().includes(term)):[]
  useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[close])
  return <div className="modal-backdrop search-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><div className="search-dialog" role="dialog" aria-modal="true" aria-label="Search your library"><div className="search-box"><Search size={21}/><input autoFocus placeholder="Search filenames, months, collections..." value={value} onChange={e=>setValue(e.target.value)}/><button onClick={close} aria-label="Close search"><X size={19}/></button></div><div className="search-results">{!term?<p>Search by filename, month, year or collection name.</p>:!matches.length&&!albumMatches.length?<p>No matches found. Try another search.</p>:<>{albumMatches.map(a=><button className="search-result" key={`a${a.id}`} onClick={()=>navigate(a.id)}><span className="result-icon"><Images size={18}/></span><span><strong>{a.name}</strong><small>Collection</small></span><ArrowRight size={16}/></button>)}{matches.map(p=><button className="search-result" key={p.id} onClick={()=>openPhoto(p)}><img src={p.thumbUrl} alt=""/><span><strong>{p.filename}</strong><small>{monthOf(p)}</small></span><ArrowRight size={16}/></button>)}</>}</div><div className="search-hint">Search is based on your library’s filenames and dates. <kbd>ESC</kbd> to close</div></div></div>
}

function Viewer({photo,list,keyboardEnabled,close,setPhoto,favourite,add,trash}:{photo:Photo;list:Photo[];keyboardEnabled:boolean;close:()=>void;setPhoto:(id:number)=>void;favourite:()=>void;add:()=>void;trash:()=>void}) {
  const [zoom,setZoom]=useState(1), index=list.findIndex(p=>p.id===photo.id)
  const next=useCallback((offset:number)=>{const p=list[(index+offset+list.length)%list.length];if(p){setPhoto(p.id);setZoom(1)}},[index,list,setPhoto])
  useEffect(()=>{if(!keyboardEnabled)return;const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')close();else if(e.key==='ArrowRight')next(1);else if(e.key==='ArrowLeft')next(-1);else if(e.key.toLowerCase()==='f')favourite();else if(e.key==='+'||e.key==='=')setZoom(z=>Math.min(3,z+.25));else if(e.key==='-')setZoom(z=>Math.max(1,z-.25))};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler)},[keyboardEnabled,close,next,favourite])
  return <div className="viewer" role="dialog" aria-modal="true" aria-label={`Viewing ${photo.filename}`}><div className="viewer-top"><button className="viewer-button" onClick={close} aria-label="Close viewer"><X/></button><div className="viewer-name"><strong>{photo.filename}</strong><span>{dateOf(photo).toLocaleDateString(undefined,{dateStyle:'long'})} · {bytes(photo.size)}{photo.width&&photo.height?` · ${photo.width} × ${photo.height}`:''}</span></div><div className="viewer-actions"><button className="viewer-button" onClick={()=>setZoom(z=>Math.max(1,z-.25))} aria-label="Zoom out"><ZoomOut/></button><button className="viewer-button" onClick={()=>setZoom(z=>Math.min(3,z+.25))} aria-label="Zoom in"><ZoomIn/></button><button className="viewer-button" onClick={()=>{if(document.fullscreenElement){void document.exitFullscreen()}else{void document.documentElement.requestFullscreen?.()}}} aria-label="Toggle full screen"><Maximize/></button><button className={`viewer-button ${photo.favourite?'is-favourite':''}`} onClick={favourite} aria-label="Toggle favourite"><Heart fill={photo.favourite?'currentColor':'none'}/></button><button className="viewer-button" onClick={add} aria-label="Add to collection"><FolderPlus/></button><a className="viewer-button" href={photo.downloadUrl} download={photo.filename} aria-label="Download photograph"><Download/></a><button className="viewer-button" onClick={trash} aria-label={photo.trashed?'Restore photograph':'Move to recently deleted'}>{photo.trashed?<RotateCcw/>:<Trash2/>}</button></div></div><div className="viewer-stage"><button className="viewer-arrow" onClick={()=>next(-1)} aria-label="Previous photograph"><ChevronLeft/></button><div className="viewer-image"><img src={photo.imageUrl} alt={photo.filename} style={{transform:`scale(${zoom})`}}/></div><button className="viewer-arrow" onClick={()=>next(1)} aria-label="Next photograph"><ChevronRight/></button></div><div className="filmstrip">{list.map(p=><button className={p.id===photo.id?'active':''} key={p.id} onClick={()=>{setPhoto(p.id);setZoom(1)}} aria-label={`View ${p.filename}`}><img src={p.thumbUrl} alt=""/></button>)}</div></div>
}

export default function App(){return new URLSearchParams(window.location.search).has('legacy')?<LegacyApp/>:<QueryClientProvider client={client}><HashRouter><AppShell/></HashRouter></QueryClientProvider>}
