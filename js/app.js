'use strict';
// CONFIGURATION
const CONFIG = Object.freeze({
  initialView: {lat: 18, lng: 8, altitude: 1.7},
  rotationSpeed: 0.35,
  zoomFactor: 1.28,
  minAltitude: 0.2,
  maxAltitude: 5,
  quality: {eco: {ratio: 0.75, help:'Reduced pixel density for integrated graphics.'}, balanced:{ratio:1,help:'Native CSS pixel density.'}, high:{ratio:1.5,help:'Higher pixel density; may be slower on integrated graphics.'}}
});
const $ = id => document.getElementById(id);
let earth, countries = [], observer, selected = null, paused = false;
let monitor, globeOffscreen = false;
const globeControls = ['rotate','grid','quality','pause','reset','zoom-in','zoom-out','demo-paths','filter-category','filter-destination','filter-reset','focus-map','map-mode'];
const setControlsEnabled = enabled => globeControls.forEach(id => $(id).disabled = !enabled);
const clock = () => $('clock').textContent = new Date().toISOString().slice(11,19) + ' UTC';
clock(); setInterval(clock,1000);
$('fullscreen').disabled = !document.fullscreenEnabled;
$('fullscreen').addEventListener('click',async()=>{
  try { if(document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch(err){ $('fullscreen').title='Fullscreen unavailable: '+err.message; }
});
document.addEventListener('fullscreenchange',()=>{
  const active=!!document.fullscreenElement;
  $('fullscreen').setAttribute('aria-pressed',String(active));
  $('fullscreen').querySelector('span').textContent=active?'Exit fullscreen':'Fullscreen';
});
function showError(err){
  $('engine').textContent='UNAVAILABLE'; $('loading').hidden=false;
  $('loading').textContent='3D Earth unavailable. '+err.message+' Use a WebGL-capable browser or restart after enabling graphics acceleration.';
  setControlsEnabled(false);
}
function resize(){
  if(!earth)return;
  const {clientWidth:w,clientHeight:h}=$('stage');
  if(w&&h) earth.width(w).height(h);
}
function applyQuality(){
  const q=CONFIG.quality[$('quality').value] || CONFIG.quality.eco;
  earth.renderer().setPixelRatio(Math.min(window.devicePixelRatio||1,q.ratio));
  $('quality-label').textContent=$('quality').value[0].toUpperCase()+$('quality').value.slice(1)+' quality';
  $('quality-help').textContent=q.help;
  resize();

  if(typeof syncRadarMotion === 'function'){
    syncRadarMotion();
  }
}
function updateCoordinates(){
  const p=earth.pointOfView();
  if(Number.isFinite(p.lat)&&Number.isFinite(p.lng)) $('coordinates').textContent='LAT '+p.lat.toFixed(1)+'° · LON '+p.lng.toFixed(1)+'°';
}
function resizeZoom(factor){
  const p=earth.pointOfView();
  earth.pointOfView({...p,altitude:Math.max(CONFIG.minAltitude,Math.min(CONFIG.maxAltitude,p.altitude*factor))},0);
  updateCoordinates();
}
function selectCountry(feature){
  selected=feature||null;
  $('country-name').textContent=selected?selected.properties.name:'No region selected';
  $('country-info').textContent=selected?'Natural Earth country geometry. No threat observations are associated with this selection.':'Select a country on the globe to inspect its geography.';
  if(radarMode()){
    renderRadarRegion();
    return;
  }
  earth.polygonCapColor(d=>d===selected?'#257b9b':'#103b50');
}
function syncAnimation(){
  if(!earth)return;

  const suspended=paused||document.hidden||globeOffscreen;

  if(suspended){
    earth.pauseAnimation();
  }else{
    earth.resumeAnimation();
  }

  earth.controls().autoRotate=$('rotate').checked&&!suspended;

  if(typeof syncRadarMotion === 'function'){
    syncRadarMotion();
  }

  syncVisualEffects();

  if(monitor){
    monitor.setState(
      paused?'paused':
      document.hidden?'hidden':
      globeOffscreen?'offscreen':'active'
    );
  }
}
async function init(){
  setControlsEnabled(false);
  try {
    if(typeof Globe!=='function'||typeof topojson==='undefined')throw new Error('Local rendering assets are missing.');
    const response=await fetch('assets/geography/countries-110m.json');
    if(!response.ok)throw new Error('Country geography could not be loaded.');
    const shapes=await response.json();
    countries=topojson.feature(shapes,shapes.objects.countries).features;
    earth=new Globe($('globe'),{animateIn:false,rendererConfig:{antialias:false,alpha:true,powerPreference:'low-power'}})
      .backgroundColor('rgba(0,0,0,0)')
      .showAtmosphere(true).atmosphereColor('#39c4e9').atmosphereAltitude(0.17)
      .showGraticules(true)
      .polygonsData(countries).polygonAltitude(0.005)
      .polygonCapColor(()=> '#103b50').polygonSideColor(()=> '#133347').polygonStrokeColor(()=> '#4696ad')
      .polygonsTransitionDuration(0).onPolygonClick(selectCountry);
    $('demo-paths').checked=false;
    configureLiveGeometry(earth);
    const material=earth.globeMaterial();
    material.color.set('#071b2a');material.shininess=5;
    earth.pointOfView(CONFIG.initialView,0);
    const controls=earth.controls();
    controls.autoRotateSpeed=CONFIG.rotationSpeed;
    controls.autoRotate=$('rotate').checked&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('rotate').checked=controls.autoRotate;
    controls.addEventListener('change',updateCoordinates);
    observer=new ResizeObserver(resize);observer.observe($('stage'));
    applyQuality();updateCoordinates();
    $('region-count').textContent=String(countries.length);
    $('engine').textContent='WEBGL';
    $('loading').hidden=true;setControlsEnabled(true);

    monitor=configureMonitor($('stage'), visible=>{
      globeOffscreen=!visible;
      syncAnimation();
    });

    syncAnimation();
    $('rotate').addEventListener('change',syncAnimation);
    $('grid').addEventListener('change',()=>earth.showGraticules($('grid').checked));
    $('quality').addEventListener('change',applyQuality);
    $('pause').addEventListener('click',()=>{
      paused=!paused;syncAnimation();
      $('pause').textContent=paused?'Resume rendering':'Pause rendering';
      $('pause').setAttribute('aria-pressed',String(paused));
      ['rotate','grid','quality','reset','zoom-in','zoom-out','demo-paths','filter-category','filter-destination','filter-reset'].forEach(id=>$(id).disabled=paused);
    });
    $('reset').addEventListener('click',()=>{earth.pointOfView(CONFIG.initialView,0);selectCountry(null);updateCoordinates();});
    $('zoom-in').addEventListener('click',()=>resizeZoom(1/CONFIG.zoomFactor));
    $('zoom-out').addEventListener('click',()=>resizeZoom(CONFIG.zoomFactor));
    document.addEventListener('visibilitychange',syncAnimation);
    configureRadar();
    configureVisualEffects();
    window.sentinelDisplaySettingsReady?.();
    $('map-mode').value = 'radar';
    $('demo-paths').checked = false;
    configureLiveEvents(earth);
  }catch(err){showError(err);}
}
init();
