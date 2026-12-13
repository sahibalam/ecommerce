import {useEffect,useState,useRef} from 'react';
import {Link} from 'react-router-dom';
import api from '../../api/apiClient';
import Fallback from './HomeHeroFallback';
import './hero-carousel.css';
export default function HomeHero(){
 const [loading,setLoading]=useState(true);
 const [slides,setSlides]=useState([]),[index,setIndex]=useState(0),[seconds,setSeconds]=useState(5),[pause,setPause]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches),[hover,setHover]=useState(false),[focus,setFocus]=useState(false);const touch=useRef(null),swipe=useRef(0);
 useEffect(()=>{
  const c=new AbortController();let busy=false,initial=true;
  const preload=(url)=>new Promise(resolve=>{
   const img=new Image();let timer;
   const finish=ok=>{clearTimeout(timer);img.onload=null;img.onerror=null;c.signal.removeEventListener('abort',abort);resolve(ok)};
   const abort=()=>finish(false);
   if(c.signal.aborted)return resolve(false);
   c.signal.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>finish(false),12000);
   img.onload=()=>finish(true);img.onerror=()=>finish(false);img.src=url;
  });
  const load=async()=>{
   if(busy||c.signal.aborted)return;busy=true;
   try{
    const {data}=await api.get('/banners',{signal:c.signal,timeout:15000});
    if(c.signal.aborted||!data.success||!Array.isArray(data.data?.banners))return;
    let s=data.data.banners;
    if(initial&&s.length){
     const mobile=window.matchMedia('(max-width:600px)').matches;
     const results=await Promise.all(s.map(b=>preload(mobile&&b.mobileUrl?b.mobileUrl:b.desktopUrl)));
     s=s.filter((b,i)=>results[i]);
    }
    if(c.signal.aborted)return;
    setSlides(s);setIndex(i=>s.length?i%s.length:0);setSeconds(data.data.interval);
   }catch{}finally{busy=false;if(!c.signal.aborted){initial=false;setLoading(false)}}
  };
  load();const t=setInterval(load,45000);return()=>{c.abort();clearInterval(t)};
 },[]);
 useEffect(()=>{if(slides.length<2||pause||hover||focus)return;const t=setTimeout(()=>{if(!document.hidden)setIndex(i=>(i+1)%slides.length);else setIndex(i=>i)},seconds*1000);const resume=()=>{if(!document.hidden)setIndex(i=>(i+1)%slides.length)};document.addEventListener('visibilitychange',resume);return()=>{clearTimeout(t);document.removeEventListener('visibilitychange',resume)}},[index,slides.length,seconds,pause,hover,focus]);
 if(loading)return <section className="hbc" aria-label="Loading homepage banners" aria-busy="true"><div className="hbc-stage hbc-loading"/></section>;
 if(!slides.length)return <Fallback/>;
 const move=n=>setIndex(i=>(i+n+slides.length)%slides.length);
 return <section className="hbc" aria-label="Homepage banners" onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false)}}><h1 className="hbc-sr">Explore our beauty collections</h1><div className="hbc-stage" onTouchStart={e=>touch.current=[e.touches[0].clientX,e.touches[0].clientY]} onTouchEnd={e=>{if(!touch.current)return;const dx=e.changedTouches[0].clientX-touch.current[0],dy=e.changedTouches[0].clientY-touch.current[1];touch.current=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)){swipe.current=Date.now();move(dx<0?1:-1)}}}>{slides.map((b,i)=><div key={b.id} className={'hbc-slide '+(i===index?'active':'')} aria-hidden={i!==index}><Link to={b.link} tabIndex={i===index?0:-1} onClick={e=>{if(Date.now()-swipe.current<500)e.preventDefault()}}><picture>{b.mobileUrl&&<source media="(max-width:600px)" srcSet={b.mobileUrl}/>}<img src={b.desktopUrl} alt={b.altText} onError={()=>{setSlides(s=>s.filter(x=>x.id!==b.id));setIndex(0)}}/></picture></Link></div>)}{slides.length>1&&<><button className="hbc-prev" aria-label="Previous banner" onClick={()=>move(-1)}>‹</button><button className="hbc-next" aria-label="Next banner" onClick={()=>move(1)}>›</button></>}</div>{slides.length>1&&<div className="hbc-controls">{slides.map((b,i)=><button key={b.id} aria-label={'Banner '+(i+1)} aria-pressed={i===index} onClick={()=>setIndex(i)}>{i===index?'●':'○'}</button>)}<button onClick={()=>setPause(p=>!p)}>{pause?'Play':'Pause'}</button></div>}</section>;
}
