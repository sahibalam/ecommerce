import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight,Flower2} from 'lucide-react';
import api from '../../api/apiClient';
import './beauty-category-showcase.css';
function CategoryCard({item,index}) {
 const [image,setImage]=useState('');
 useEffect(()=>{
  const controller=new AbortController();
  setImage('');
  api.get('/category-images/'+encodeURIComponent(item.slug),{signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setImage(r.data.data.url||'');}).catch(()=>{});
  return ()=>controller.abort();
 },[item.slug]);
 return <Link to={`/categories/${item.slug}`} className={`beauty-category-card beauty-tone-${index%4}`}>
  <div className="beauty-category-art">
   {image?<img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setImage('')}/>:<div className="beauty-category-fallback"><Flower2 size={64} strokeWidth={0.8} aria-hidden="true"/></div>}
  </div>
  <div className="beauty-category-copy"><div><h3>{item.name}</h3><span>Explore category</span></div><span className="beauty-category-arrow"><ArrowUpRight size={20} aria-hidden="true"/></span></div>
 </Link>;
}
export default function BeautyCategoryShowcase({title,items}){
 return <section className="home-section beauty-category-section"><header className="beauty-category-heading"><span>DISCOVER YOUR DAILY RITUAL</span><h2>{title}</h2><p>Thoughtfully curated for every part of your beauty routine.</p></header><div className="beauty-category-grid">{items.map((item,index)=><CategoryCard key={item.id} item={item} index={index}/>)}</div><Link className="beauty-category-all" to="/products">Explore all products <ArrowUpRight size={16} aria-hidden="true"/></Link></section>;
}
