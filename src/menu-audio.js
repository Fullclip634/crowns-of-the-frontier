const LAUNCH_ACTIONS=new Set(['custom-start','lan-start','chronicle-begin']);

export function menuButtonCue(target,playing){
  const button=target?.closest?.('button,a[data-action]');
  if(!button||button.matches(':disabled,[aria-disabled="true"]'))return null;
  if(button.dataset.action==='chronicle-begin'&&button.closest('#chronicle-root'))return 'launch';
  if(playing||!button.closest('#landing,#modal-root'))return null;
  return button.hasAttribute('data-start')||button.hasAttribute('data-atlas-launch')||
    LAUNCH_ACTIONS.has(button.dataset.action)?'launch':'click';
}

export function buildMenuBladeBuffer(context,launch){
  const rate=context.sampleRate,duration=launch?.22:.15;
  const buffer=context.createBuffer(1,Math.ceil(duration*rate),rate);
  const samples=buffer.getChannelData(0);
  let seed=0x6c62272e,slow=0,fast=0;
  const accent=duration*.59,attack=Math.max(1,rate*.008);
  let peak=0;
  for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=(seed/0x80000000)-1;
    const progress=i/samples.length;
    const time=i/rate;
    // The rising band and uneven pressure give the blade a short sliding scrape.
    slow+=(noise-slow)*.12;
    fast+=(noise-fast)*(.24+progress*.30);
    const sweep=Math.sin(Math.PI*progress)**1.45;
    const scrape=(fast-slow)*sweep*(.85+.15*Math.sin(2*Math.PI*37*time));
    // A brief, damped steel resonance as the blade clears the scabbard.
    const ringTime=Math.max(0,time-accent);
    const fundamental=launch?640:865;
    const ring=Math.min(1,ringTime*550)*Math.exp(-ringTime*52)*
      (.18*Math.sin(2*Math.PI*fundamental*ringTime)+.08*Math.sin(2*Math.PI*fundamental*1.67*ringTime));
    const fade=Math.min(1,i/attack,(samples.length-1-i)/attack);
    samples[i]=(scrape+ring)*fade;
    peak=Math.max(peak,Math.abs(samples[i]));
  }
  if(peak>0)for(let i=0;i<samples.length;i++)samples[i]*=.84/peak;
  return buffer;
}
