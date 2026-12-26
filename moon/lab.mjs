import {TYPES as T,label,solve,edgeKey,junction} from './engine.mjs'
import {products,rankProducts,expansion,planProduct,removeBottlenecks} from './planner.mjs'

export function openLab({p,r,modal,fmt,cash,art,icon,line,note,apply,update},tab='best',choice=null){
  const el=s=>document.getElementById(s)
  const sold=r.links.filter(e=>r.by[e.to].type==='sale').sort((a,b)=>b.rate*T[b.type].price-a.rate*T[a.type].price)
  let product=choice||sold[0]?.type||'refined',ideal=true,next=null,extend=null
  const diff=(v,fn=fmt)=>(v>1e-6?'+':v<-1e-6?'−':'')+fn(Math.abs(v)<1e-6?0:Math.abs(v))
  const current=r.totals
  const mixed=p.nodes.some(n=>n.fleet?.mode==='away'&&n.fleet.r&&!n.fleet.rRate)
  const rows=[]
  for(const n of p.nodes){
    const push=(key,name)=>rows.push({id:n.id,key,name:'#'+n.id+' · '+name})
    if(n.fleet){
      if(n.fleet.mode!=='sample'){
        if(n.fleet.mode!=='unit'||n.fleet.jRate)push('j','J.O.O.N.A.S.')
        if(n.fleet.mode!=='unit'||n.fleet.rRate)push('r','R.O.N.I.')
      }
      push('receivers','Receptores')
    }else if(T[n.type])push('qty',n.type==='sale'?'Entradas da base':n.type==='dust'?'Poeira (kg/min)':label(n))
  }
  for(const e of r.links)rows.push({key:'belt',id:edgeKey(e),name:'Esteira de '+T[e.type].name.toLowerCase()+' · #'+e.from+' → #'+e.to})
  function delta(a){
    const change=a.revenue-current.revenue
    return `<div class="scenario">
      <div><small>Receita por minuto</small><b>${cash(a.revenue)}</b></div>
      <strong class="${change<-.00001?'negative':''}">${diff(change,cash)}</strong></div>`
  }
  const applyBtn=title=>'<button class="btn primary wide" data-lab="apply">'+title+'</button>'
  function draw(){
    modal('Planejamento',`<div class="labRoot">
      <div class="tabs">${[['best','Otimizar'],['compare','Comparar'],['grow','Expandir']].map(([k,t])=>`<button aria-pressed="${k===tab}" data-lab="${k}">${t}</button>`).join('')}</div>
      <div class="labBase">${line(current.peak?'Receita teórica atual':'Receita atual',cash(current.revenue)+'/min')}${line('Coleta antes dos receptores',fmt(current.raw)+' kg/min')}${mixed?note('Coleta à distância com R.O.N.I. no pico teórico. Informe a taxa medida em Frota para calibrar.') : ''}</div>
      <div id="labTools"></div><div id="labOutput" aria-live="polite"></div></div>`)
    const root=el('labTools'),out=el('labOutput')
    if(!p.nodes.some(n=>n.type==='dust')){out.innerHTML=note('Adicione uma entrada de poeira ou uma frota para comparar os produtos.');return}
    const toggle=current.robots?'<label class="toggle"><input type="checkbox" id="ideal" '+(ideal?'checked':'')+'>Dimensionar o mínimo de receptores para toda a frota</label>':''
    if(tab==='grow'){
      root.innerHTML=`<label>Equipamento ou trecho<select id="extra">${rows.map((v,i)=>`<option value="${i}">${v.name}</option>`).join('')}</select></label>
        <label>Quantidade adicional<input type="number" value="1" inputmode="numeric" min="1" max="9999" id="extraAmount"></label><label class="toggle" id="keepRow"><input type="checkbox" id="keepReceivers" checked>Manter a quantidade atual de receptores</label>`
    }else root.innerHTML=(tab==='best'?'<label>Produto final<select id="planProduct">'+products.map(k=>`<option value="${k}" ${k===product?'selected':''}>${T[k].name}</option>`).join('')+'</select></label>':'')+toggle
    function preview(){
      next=extend=null
      try{
        if(el('ideal'))ideal=el('ideal').checked
        if(tab==='grow'){
          const item=rows[+el('extra').value],amount=+el('extraAmount').value
          el('keepRow').hidden=!['j','r'].includes(item.key)||!!r.by[item.id]?.fleet?.receivers
          next=expansion(p,item.id,item.key,amount,el('keepReceivers').checked)
          const a=solve(next),t=a.totals
          let tip=a.transport.issues.length?'Transporte limitado em '+a.transport.issues.length+' pontos.':t.held>0?'Os receptores ainda limitam a entrega.':Math.abs(t.revenue-current.revenue)<1e-5?'Este acréscimo isolado não aumenta a venda.':t.receivers!==current.receivers&&['r','j'].includes(item.key)?'O cálculo inclui o redimensionamento automático dos receptores.':'O restante da fábrica foi mantido.'
          out.innerHTML=delta(t)+line('Variação por hora',diff((t.revenue-current.revenue)*60,cash))+
            line('Coleta adicional',diff(t.raw-current.raw)+' kg/min')+line('Mudança na entrega',diff(t.dust-current.dust)+' kg/min')+line('Mudança na venda',diff(t.sold-current.sold)+' kg/min')+
            line('Mudança na potência',diff(t.kw-current.kw)+' kW')+line('Receptores',current.receivers+' → '+t.receivers)+
            line('Esteiras',current.lanes+' → '+t.lanes)+note(tip)+applyBtn('Aplicar só esta expansão')
          if(a.transport.issues.length&&a.transport.freeRevenue>t.revenue+1e-6){
            try{extend=removeBottlenecks(next,a)
              out.innerHTML+=note('Ampliando também o transporte, a receita chega a '+cash(a.transport.freeRevenue)+'/min.')+
                '<button class="btn wide" data-lab="extend">Expandir e ajustar o transporte</button>'
            }catch{}
          }
          return
        }
        if(tab==='compare'){
          const plans=rankProducts(p,ideal),max=plans[0].stats?.revenue||1
          out.innerHTML=note('Mesma coleta, mesmo bônus de '+p.bonus+'% e mesmo nível padrão de esteira. Toque em um produto para abrir o plano.')+
            plans.map(({k,stats:t,error})=>t?`<button class="rank" data-lab="show-${k}" style="--c:${T[k].color};--w:${t.revenue/max*100}%">
              ${art(k)}<span><span class="rankLine"><b>${T[k].name}</b><strong>${cash(t.revenue)}/min</strong></span><i></i>
              <small>${fmt(t.sold)} kg/min · ${fmt(t.machines)} máq. · ${fmt(t.lanes)} esteiras</small></span></button>`:note(T[k].name+' · '+error)).join('')+
            note('Receita bruta com linhas dimensionadas do zero. Inclui o consumo da fornalha e a diferença entre peso e quantidade de itens.')
          return
        }
        product=el('planProduct').value
        next=planProduct(p,product,ideal)
        const a=solve(next),t=a.totals
        out.innerHTML=delta(t)+line('Poeira entregue',fmt(t.dust)+' kg/min')+line('Saída para venda',fmt(t.sold)+' kg/min')+
          line('Potência instalada',fmt(t.kw)+' kW')+
          '<h3>Montagem proposta</h3>'+
          (t.robots?line('Receptores',current.receivers+' → '+t.receivers):'')+
          next.nodes.filter(n=>n.type!=='dust').map(n=>line(n.type==='sale'?'Entradas da base':label(n)+' · '+(junction(n)?T[n.material].name:T[n.type].name),fmt(n.qty))).join('')+
          line('Esteiras entre grupos',fmt(t.lanes))+note('Nova linha direta para a coleta disponível, com as máquinas arredondadas para cima. Mantém as fontes, o bônus e o nível padrão. Junções e limites personalizados ficam no mapa anterior.')+
          applyBtn('Criar projeto otimizado')+note('O projeto atual fica em Meus projetos.')
      }catch(err){next=null;out.textContent=err.message}
    }
    root.oninput=preview
    root.parentElement.onclick=e=>{
      const key=e.target.closest('[data-lab]')?.dataset.lab
      if(!key)return
      if(key==='apply'&&next)return tab==='grow'?update(next):apply(next)
      if(key==='extend'&&extend)return update(extend)
      if(key.startsWith('show-')){product=key.slice(5);tab='best'}
      else if(['best','compare','grow'].includes(key))tab=key
      draw()
    }
    preview()
  }
  draw()
}
