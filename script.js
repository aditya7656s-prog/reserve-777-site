(function(){
  var $=function(i){return document.getElementById(i)};
  var splash=$('splash');
  function endSplash(){if(splash.classList.contains('leaving')||splash.classList.contains('done'))return;splash.classList.add('leaving');setTimeout(function(){splash.classList.add('done')},850)}
  setTimeout(function(){splash.classList.add('done')},10950);$('skip').addEventListener('click',endSplash);

  var burger=$('burger'),mnav=$('mnav');
  burger.addEventListener('click',function(){var o=mnav.classList.toggle('open');burger.setAttribute('aria-expanded',o);burger.textContent=o?'✕':'☰'});

  function show(id){
    clearTimeout(window.RS_auto);
    if(window.RS_trk)window.RS_trk.forEach(function(t){t.stop()});
    document.querySelectorAll('.view').forEach(function(v){v.classList.toggle('on',v.id===id)});
    if(id==='v-donor'){$('f-donor').hidden=false;$('ok-donor').hidden=true;donorMap.init()}
    if(id==='v-ngo'){$('f-ngo').hidden=false;$('ok-ngo').hidden=true}
    if(id==='v-verify')$('v-verify').dispatchEvent(new Event('vreset'));
    if(id==='v-ngoreq')rqOpen();
    if(id==='v-map')ngoMap.init();
    if(id==='v-dtrack')dTrk.start(true);
    if(id==='v-ntrack')rTrk.start(true);
    mnav.classList.remove('open');burger.textContent='☰';
    window.scrollTo({top:0,behavior:'smooth'});setTimeout(updateProgress,0);
  }
  document.addEventListener('click',function(e){
    var go=e.target.closest('[data-go]');
    if(go){e.preventDefault();show(go.getAttribute('data-go'));return}
  });

  function bad(g,b){g.classList.toggle('invalid',b);return b}
  function basic(form){
    var first=null;
    form.querySelectorAll('.field').forEach(function(g){
      var el=g.querySelector('input[data-req],input[data-phone],input[data-email],textarea[data-req]');
      if(!el)return;var v=el.value.trim(),b=false;
      if(el.hasAttribute('data-req')&&v==='')b=true;
      if(!b&&el.hasAttribute('data-phone')){var d=v.replace(/\D/g,'');b=!(d.length>=7&&d.length<=15&&/^[+\d\s()-]+$/.test(v))}
      if(!b&&el.hasAttribute('data-email')&&v!=='')b=!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      if(bad(g,b)&&!first)first=el;
    });
    return first;
  }
  function done(first){if(first){first.scrollIntoView({behavior:'smooth',block:'center'});if(first.focus)first.focus();return false}return true}

  /* Donator verification, then on to the event-type page */
  (function(){
    var form=$('verifyForm'),photoInput=$('photo'),preview=$('preview'),locBtn=$('locBtn'),locationResult=$('locationResult');
    var verifiedLocation=null,photoFile=null,photoGps=null,advance;

    function showError(id,msg){$(id+'Error').textContent=msg;var f=$(id);if(f)f.classList.add('invalid')}
    function clearErrors(){
      form.querySelectorAll('.verr').forEach(function(e){e.textContent=''});
      form.querySelectorAll('.invalid').forEach(function(e){e.classList.remove('invalid')});
    }
    $('v-verify').addEventListener('vreset',function(){
      clearTimeout(advance);form.reset();clearErrors();$('idNumField').hidden=true;
      verifiedLocation=null;photoFile=null;photoGps=null;
      preview.style.display='none';$('photoGeo').textContent='';locationResult.textContent='';
      form.hidden=false;$('vSuccess').hidden=true;
    });

    /* Read the GPS location stored inside a photo (EXIF data) */
    function readGps(file){
      return file.arrayBuffer().then(function(buf){
        try{
          var view=new DataView(buf),tiff=null,pos;
          if(view.getUint16(0)===0xFFD8){
            pos=2;
            while(pos+4<view.byteLength&&view.getUint8(pos)===0xFF){
              var marker=view.getUint8(pos+1);
              if(marker===0xDA)break;
              if(marker===0xE1&&view.getUint32(pos+4)===0x45786966){tiff=pos+10;break}
              pos+=2+view.getUint16(pos+2);
            }
          }else if(view.getUint32(0)===0x89504E47){
            pos=8;
            while(pos+8<view.byteLength){
              if(view.getUint32(pos+4)===0x65584966){tiff=pos+8;break}
              pos+=12+view.getUint32(pos);
            }
          }
          if(tiff===null)return null;
          var little=view.getUint16(tiff)===0x4949;
          var u16=function(o){return view.getUint16(tiff+o,little)},u32=function(o){return view.getUint32(tiff+o,little)};
          function readTags(offset){var t={},c=u16(offset);for(var i=0;i<c;i++){var e=offset+2+i*12;t[u16(e)]=e+8}return t}
          function toDecimal(vp,ref){
            var base=u32(vp),part=function(i){return u32(base+i*8)/u32(base+i*8+4)};
            var v=part(0)+part(1)/60+part(2)/3600;return(ref==='S'||ref==='W')?-v:v;
          }
          var ifd0=readTags(u32(4));
          if(!ifd0[0x8825])return null;
          var gps=readTags(u32(ifd0[0x8825]));
          if(!gps[2]||!gps[4])return null;
          var latRef=String.fromCharCode(view.getUint8(tiff+gps[1])),lngRef=String.fromCharCode(view.getUint8(tiff+gps[3]));
          var lat=toDecimal(gps[2],latRef),lng=toDecimal(gps[4],lngRef);
          if(isNaN(lat)||isNaN(lng)||(lat===0&&lng===0))return null;
          return{lat:lat,lng:lng};
        }catch(err){return null}
      });
    }
    function distanceMetres(a,b){
      var rad=function(d){return d*Math.PI/180};
      var h=Math.pow(Math.sin(rad(b.lat-a.lat)/2),2)+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.pow(Math.sin(rad(b.lng-a.lng)/2),2);
      return 2*6371000*Math.asin(Math.sqrt(h));
    }

    photoInput.addEventListener('change',function(){
      var file=photoInput.files[0];
      $('photoError').textContent='';photoInput.classList.remove('invalid');
      preview.style.display='none';photoFile=null;photoGps=null;$('photoGeo').textContent='';
      if(!file)return;
      if(['image/jpeg','image/png'].indexOf(file.type)<0){showError('photo','Please upload a JPG, JPEG or PNG image.');photoInput.value='';return}
      if(file.size>5*1024*1024){showError('photo','The image is larger than 5 MB. Please choose a smaller one.');photoInput.value='';return}
      preview.src=URL.createObjectURL(file);preview.style.display='block';
      $('photoGeo').textContent='Checking the photo for location data...';
      readGps(file).then(function(gps){
        if(photoInput.files[0]!==file)return;
        if(!gps){
          preview.style.display='none';photoInput.value='';$('photoGeo').textContent='';
          showError('photo','This photo has no location data. Turn on location tagging in your camera settings, take a new photo at your kitchen and upload it.');
          return;
        }
        photoFile=file;photoGps=gps;window.RS_donorLoc=window.RS_donorLoc||{lat:gps.lat,lng:gps.lng};
        $('photoGeo').innerHTML='<span class="okt">Geotag found in photo:</span> '+gps.lat.toFixed(5)+', '+gps.lng.toFixed(5);
      });
    });

    locBtn.addEventListener('click',function(){
      $('locationError').textContent='';
      if(!navigator.geolocation){locationResult.textContent='Your browser does not support location access.';return}
      locationResult.textContent='Requesting your location...';
      navigator.geolocation.getCurrentPosition(function(pos){
        verifiedLocation={lat:pos.coords.latitude,lng:pos.coords.longitude,accuracy:Math.round(pos.coords.accuracy)};window.RS_donorLoc={lat:pos.coords.latitude,lng:pos.coords.longitude};
        locationResult.innerHTML='<span class="okt">Location captured.</span><br>Latitude '+verifiedLocation.lat.toFixed(5)+', Longitude '+verifiedLocation.lng.toFixed(5)+' (accuracy about '+verifiedLocation.accuracy+' m)';
      },function(error){
        verifiedLocation=null;var msg='We could not get your location.';
        if(error.code===1)msg='Location permission was denied. Please allow location access and try again.';
        if(error.code===2)msg='Your location is unavailable right now. Please try again.';
        if(error.code===3)msg='Getting your location took too long. Please try again.';
        locationResult.textContent='';$('locationError').textContent=msg;
      },{enableHighAccuracy:true,timeout:15000});
    });


    /* Identity verification: show the Aadhaar or PAN label when that type is chosen */
    var IDS={
      'Aadhaar':{label:'Aadhaar number',ph:'1234 5678 9012',hint:'12 digits',max:14,mode:'numeric',clean:function(v){return v.replace(/\D/g,'').slice(0,12)},show:function(v){return v.replace(/(\d{4})(?=\d)/g,'$1 ')},ok:/^\d{12}$/,msg:'Enter a valid 12-digit Aadhaar number.'},
      'PAN':{label:'PAN card number',ph:'ABCDE1234F',hint:'5 letters, 4 digits, 1 letter',max:10,mode:'text',clean:function(v){return v.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10)},show:function(v){return v},ok:/^[A-Z]{5}\d{4}[A-Z]$/,msg:'Enter a valid PAN, e.g. ABCDE1234F.'}
    };
    $('idType').addEventListener('change',function(){
      var t=IDS[this.value];$('idNumField').hidden=!t;$('idNum').value='';$('idNumError').textContent='';$('idNum').classList.remove('invalid');
      if(!t)return;
      $('idNumLabel').innerHTML=t.label+' <span class="opt">(optional)</span>';
      $('idNum').placeholder=t.ph;$('idNum').maxLength=t.max;$('idNum').inputMode=t.mode;
      $('idNumHint').textContent='Format: '+t.hint;
    });
    $('idNum').addEventListener('input',function(){var t=IDS[$('idType').value];if(t)this.value=t.show(t.clean(this.value))});

    form.addEventListener('submit',function(e){
      e.preventDefault();clearErrors();var valid=true;
      var fssai=$('fssai').value.trim();
      if(fssai===''){showError('fssai','Enter your FSSAI certificate number.');valid=false}
      else if(!/^\d{14}$/.test(fssai)){showError('fssai','The FSSAI number must be exactly 14 digits.');valid=false}
      if($('idType').value===''){showError('idType','Select an ID type.');valid=false}
      var t=IDS[$('idType').value];
      var n=t?t.clean($('idNum').value):'';
      if(t&&n!==''&&!t.ok.test(n)){showError('idNum',t.msg);valid=false}
      if(verifiedLocation&&photoGps&&distanceMetres(photoGps,verifiedLocation)>1000){
        $('locationError').textContent="The photo's location is about "+(distanceMetres(photoGps,verifiedLocation)/1000).toFixed(1)+' km from your current location. Upload a photo taken at your kitchen.';
        valid=false;
      }
      if(!$('agree').checked){$('agreeError').textContent='Please confirm the declaration.';valid=false}
      if(!valid){
        var first=form.querySelector('.invalid,.verr:not(:empty)');
        if(first)first.scrollIntoView({behavior:'smooth',block:'center'});
        return;
      }
      /* Status is always "Pending Review"; approval is done by an admin. Send the data to your server here. */
      form.hidden=true;$('vSuccess').hidden=false;
      window.scrollTo({top:0,behavior:'smooth'});

    });
  })();

  function fertClose(){var p=$('fert-pop');if(!p.hidden){p.hidden=true;$('spoilt').focus()}}
  function fert(){var v=parseFloat($('spoilt').value),q=parseFloat($('qty').value),p=$('fert-pop');
    if(!isNaN(v)&&v>0&&(isNaN(q)||v<=q)){$('fert-amt').textContent=v+' '+$('unit').value;p.hidden=false;$('fert-ok').focus()}}
  function calc(){$('u2').textContent=$('unit').value}
  $('unit').addEventListener('input',calc);
  $('spoilt').addEventListener('change',fert);
  $('fert-ok').addEventListener('click',fertClose);
  $('fert-pop').addEventListener('click',function(e){if(e.target===this)fertClose()});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')fertClose()});

  /* Donor form */
  var fd=$('f-donor'),toast=$('toast'),tt;
  fd.addEventListener('submit',function(e){
    e.preventDefault();
    var first=basic(fd),qty=parseFloat($('qty').value)||0,sp=parseFloat($('spoilt').value);
    var foods=fd.querySelectorAll('input[name=food]:checked').length>0;
    var gF=$('g-foods'),gQ=$('g-qty'),gA=$('g-all'),gC=$('g-consent'),gS=$('g-spoilt');
    if(bad(gF,!foods)&&!first)first=gF.querySelector('input');
    if(bad(gC,!fd.querySelector('input[name=consent]:checked'))&&!first)first=gC.querySelector('input');
    if(bad(gS,!isNaN(sp)&&(sp<0||sp>qty))&&!first)first=$('spoilt');
    if(!done(first))return;
    fd.hidden=true;$('ok-donor').hidden=false;$('ok-donor').scrollIntoView({block:'center',behavior:'smooth'});$('ok-dest').hidden=!sel;$('ok-dest').textContent=sel?'Your food is also marked for: '+sel.name+'.':'';
    toast.hidden=false;clearTimeout(tt);tt=setTimeout(function(){toast.hidden=true},6000);
    window.RS_lastDonation=qty>0?qty+' '+$('unit').value:'';dTrk.reset();clearTimeout(window.RS_auto);window.RS_auto=setTimeout(function(){show('v-dtrack')},2500);
  });
  fd.addEventListener('input',function(e){var g=e.target.closest('.field,fieldset');if(g)g.classList.remove('invalid')});
  fd.addEventListener('change',function(e){var g=e.target.closest('fieldset');if(g)g.classList.remove('invalid')});
  $('again').addEventListener('click',function(){
    clearTimeout(window.RS_auto);dTrk.reset();fd.reset();calc();clearSel();fd.hidden=false;$('ok-donor').hidden=true;window.scrollTo({top:0,behavior:'smooth'});
  });
  $('tx').addEventListener('click',function(){toast.hidden=true});


  /* Need map (FoodLink style): red = high demand, yellow = medium, green = food available, blue = NGO centre */
  var EM=[
    {id:1,name:'Gandhipuram',type:'high',lat:11.0183,lng:76.9725,people:320,meals:640,ngo:'Annapoorna Trust (demo)',updated:'Sample: 10:00'},
    {id:2,name:'Ukkadam',type:'high',lat:10.9887,lng:76.9606,people:280,meals:560,ngo:'Seva Kitchen (demo)',updated:'Sample: 09:30'},
    {id:3,name:'Peelamedu',type:'medium',lat:11.027,lng:77.0,people:140,meals:280,ngo:'Helping Hands (demo)',updated:'Sample: 10:15'},
    {id:4,name:'Singanallur',type:'medium',lat:10.999,lng:77.02,people:110,meals:220,ngo:'Helping Hands (demo)',updated:'Sample: 08:45'},
    {id:5,name:'Town Hall',type:'high',lat:10.994,lng:76.962,people:210,meals:420,ngo:'Seva Kitchen (demo)',updated:'Sample: 09:00'},
    {id:6,name:'RS Puram',type:'donation',lat:11.007,lng:76.95,meals:300,deadline:3,donor:'Sample Wedding Hall (demo)',updated:'Sample: 10:20'},
    {id:7,name:'Race Course',type:'donation',lat:10.999,lng:76.978,meals:180,deadline:5,donor:'Sample Restaurant (demo)',updated:'Sample: 10:05'},
    {id:8,name:'Saibaba Colony',type:'donation',lat:11.026,lng:76.94,meals:120,deadline:2,donor:'Sample Canteen (demo)',updated:'Sample: 09:50'},
    {id:9,name:'Saibaba Colony Distribution Centre',type:'ngo',lat:11.03,lng:76.945,ngo:'Annapoorna Trust (demo)',volunteers:24,updated:'Sample: 09:00'},
    {id:10,name:'Ukkadam Community Kitchen',type:'ngo',lat:10.993,lng:76.965,ngo:'Seva Kitchen (demo)',volunteers:18,updated:'Sample: 09:00'},
    {id:11,name:'Peelamedu Food Bank',type:'ngo',lat:11.023,lng:77.005,ngo:'Helping Hands (demo)',volunteers:12,updated:'Sample: 09:00'}
  ];
  var EC={high:'#e53935',medium:'#f5c518',donation:'#2eaa5c',ngo:'#1e6fd9'},
      EL={high:'Urgent need',medium:'Some need',donation:'Food available',ngo:'NGO / distribution centre'},
      sel=null;
  function esc(t){return String(t).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function km(a,b){var r=function(x){return x*Math.PI/180},dl=r(b.lat-a.lat),dg=r(b.lng-a.lng),h=Math.sin(dl/2)*Math.sin(dl/2)+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dg/2)*Math.sin(dg/2);return 12742*Math.asin(Math.sqrt(h))}
  function nearestNgo(p){return EM.filter(function(x){return x.type==='ngo'}).sort(function(a,b){return km(p,a)-km(p,b)})[0]}
  function pinIcon(c){return L.divIcon({className:'',html:'<svg class="gpin" width="42" height="56" viewBox="0 0 30 40"><path d="M15 39C15 39 2 24 2 14.5a13 13 0 0 1 26 0C28 24 15 39 15 39z" fill="'+c+'" stroke="#fff" stroke-width="2"/><circle cx="15" cy="14.5" r="5.5" fill="#fff"/></svg>',iconSize:[42,56],iconAnchor:[21,55],popupAnchor:[0,-50]})}
  function popup(d,canPick){
    var near=d.type==='ngo'?null:nearestNgo(d),nn=near?esc(near.ngo)+' ('+km(d,near).toFixed(1)+' km)':'None registered yet',rows;
    if(d.type==='donation')rows='<tr><td>Food available</td><td>'+d.meals+' meals</td></tr><tr><td>Donor</td><td>'+esc(d.donor)+'</td></tr><tr><td>Collect within</td><td>'+d.deadline+' hours</td></tr><tr><td>Nearest NGO</td><td>'+nn+'</td></tr>';
    else if(d.type==='ngo')rows='<tr><td>Organisation</td><td>'+esc(d.ngo)+'</td></tr><tr><td>Volunteers</td><td>'+d.volunteers+'</td></tr>';
    else rows='<tr><td>People</td><td>'+d.people+'</td></tr><tr><td>Meals needed</td><td>'+d.meals+'</td></tr><tr><td>Nearby NGO</td><td>'+nn+'</td></tr>';
    var pick=(canPick&&(d.type==='high'||d.type==='medium'))?'<button type="button" class="pick" data-id="'+d.id+'">Send food here</button>':'';
    return '<div class="popup"><h4>'+esc(d.name)+'</h4><span class="badge" style="background:'+EC[d.type]+';color:'+(d.type==='medium'?'#3b3200':'#fff')+'">'+EL[d.type]+'</span><table><tr><td>Updated</td><td>'+esc(d.updated)+'</td></tr>'+rows+'</table>'+pick+'<a class="dir" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination='+d.lat+','+d.lng+'">Directions in Google Maps</a></div>';
  }
  function choose(d){sel=d;$('em-sel-t').textContent='Sending food to: '+d.name+' ('+EL[d.type].toLowerCase()+')';$('em-sel').hidden=false}
  function clearSel(){sel=null;$('em-sel').hidden=true}
  /* One map engine, used by the donor form (canPick=true) and the charity map page (canPick=false) */
  function makeMap(P,canPick){
    var emap=null,elayer=null,eOn={high:1,medium:1,donation:1,ngo:1};
  function eRender(){
    elayer.clearLayers();
    EM.filter(function(d){return eOn[d.type]}).forEach(function(d){
      L.marker([d.lat,d.lng],{icon:pinIcon(EC[d.type]),title:d.name+' ('+EL[d.type]+')'}).bindPopup(popup(d,canPick)).bindTooltip(d.name.length>24?d.name.slice(0,23)+'…':d.name,{permanent:true,direction:'bottom',offset:[0,6]}).addTo(elayer);
    });
  }
  function eFit(){emap.fitBounds(EM.map(function(d){return[d.lat,d.lng]}),{padding:[40,40],maxZoom:14})}
  function init(){
    if(!$(P+'-map'))return;
    if(!emap){
      if(typeof L==='undefined'){$(P+'-map').textContent='The map could not be loaded.';return}
      emap=L.map(P+'-map',{zoomControl:false,minZoom:10,maxZoom:18}).setView([11.0168,76.9858],12);
      /* tile providers, tried in order; switches automatically if one fails */
      var OSM='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
      var PR=[
        {u:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',o:{maxZoom:18,attribution:'Tiles &copy; Esri'}},
        {u:'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',o:{maxZoom:19,subdomains:'abcd',attribution:OSM+' &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>'}},
        {u:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',o:{maxZoom:18,attribution:OSM}}
      ];
      var fb=document.createElement('div');fb.className='mfb';fb.hidden=true;fb.innerHTML='<b>Map background could not be loaded.</b> Pins and search still work. Check your internet connection. <button type="button">Retry</button>';
      emap.getContainer().appendChild(fb);L.DomEvent.disableClickPropagation(fb);
      var tiles=null,pi=-1,te=0,loaded=0,tmo=null;
      function next(){if(pi<PR.length-1)use(pi+1);else fb.hidden=false}
      function use(i){
        if(tiles)emap.removeLayer(tiles);pi=i;te=0;loaded=0;clearTimeout(tmo);
        tiles=L.tileLayer(PR[i].u,PR[i].o).addTo(emap);
        tiles.on('tileload',function(){loaded=1;te=0;fb.hidden=true;clearTimeout(tmo)});
        tiles.on('tileerror',function(){if(++te>=4&&!loaded)next()});
        tmo=setTimeout(function(){if(!loaded)next()},6000); /* nothing loaded in 6 s: try the next provider */
      }
      use(0);fb.querySelector('button').onclick=function(){fb.hidden=true;use(0)};
      L.control.zoom({position:'bottomright'}).addTo(emap);
      L.control.scale({position:'bottomleft',imperial:false}).addTo(emap);
      elayer=L.layerGroup().addTo(emap);eRender();
      var lab=function(){emap.getContainer().classList.toggle('hide-labels',emap.getZoom()<12)};
      emap.on('zoomend',lab);lab();
      emap.on('popupopen',function(e){
        var b=e.popup.getElement().querySelector('.pick');if(!b)return;
        b.addEventListener('click',function(){choose(EM.filter(function(x){return x.id==b.getAttribute('data-id')})[0]);emap.closePopup()});
      });
      /* filters */
      document.querySelectorAll('#'+P+'-filters .mchip').forEach(function(c){
        c.addEventListener('click',function(){var f=c.getAttribute('data-f');eOn[f]=eOn[f]?0:1;c.classList.toggle('on',!!eOn[f]);eRender()});
      });
      $(P+'-all').addEventListener('click',function(){
        for(var k in eOn)eOn[k]=1;
        document.querySelectorAll('#'+P+'-filters .mchip').forEach(function(c){c.classList.add('on')});eRender();
      });
      $(P+'-fit').addEventListener('click',eFit);
      /* search (never submits the donor form) */
      $(P+'-places').innerHTML=EM.map(function(d){return'<option value="'+esc(d.name)+'">'}).join('');
      function go(){
        var q=$(P+'-q').value.trim().toLowerCase();if(!q)return;
        var hit=EM.filter(function(d){return d.type!=='ngo'&&d.name.toLowerCase()===q})[0]||EM.filter(function(d){return d.name.toLowerCase().indexOf(q)>-1})[0];
        if(hit){emap.flyTo([hit.lat,hit.lng],15);$(P+'-msg').textContent='Showing sample area: '+hit.name}
        else $(P+'-msg').textContent='Not found. Try a sample area such as Gandhipuram, RS Puram or Peelamedu.';
      }
      $(P+'-go').addEventListener('click',go);
      $(P+'-q').addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();go()}});
      /* keep sized when layout changes */
      if(window.ResizeObserver){var rt;new ResizeObserver(function(){clearTimeout(rt);rt=setTimeout(function(){emap.invalidateSize()},150)}).observe(emap.getContainer())}
    }
    emap.invalidateSize();eFit();
    setTimeout(function(){emap.invalidateSize();eFit()},150);
    setTimeout(function(){emap.invalidateSize()},600);
  }
    return {init:init};
  }
  var donorMap=makeMap('em',true),ngoMap=makeMap('nm',false);
  $('em-clear').addEventListener('click',clearSel);

  /* ===== Live truck trackers (demo simulation; swap the timer for the driver's live GPS feed) ===== */
  window.RS_trk=[];
  function makeTracker(P,cfg){
    var map=null,timer=null;
    function stop(){clearInterval(timer);timer=null}
    function straight(a,b){var r=[];for(var i=0;i<=40;i++)r.push([a.lat+(b.lat-a.lat)*i/40,a.lng+(b.lng-a.lng)*i/40]);return r}
    function route(a,b,cb){
      var fin=false;function fb(){if(fin)return;fin=true;cb(straight(a,b))}
      var tm=setTimeout(fb,2500);
      try{fetch('https://router.project-osrm.org/route/v1/driving/'+a.lng+','+a.lat+';'+b.lng+','+b.lat+'?overview=full&geometries=geojson')
        .then(function(r){return r.json()}).then(function(j){
          clearTimeout(tm);if(fin)return;fin=true;
          var c=j.routes&&j.routes[0]&&j.routes[0].geometry.coordinates;
          if(c&&c.length>1)cb(c.map(function(q){return[q[1],q[0]]}),1);else cb(straight(a,b));
        }).catch(fb)}catch(e){fb()}
    }
    function start(resume){
      stop();var box=$(P+'-box');if(!box)return;
      var c=cfg(),DUR=600,sv=null;
      try{sv=JSON.parse(localStorage.getItem('rs_trk_'+P)||'null')}catch(e){}
      if(!(resume&&sv&&sv.t0)){sv={t0:Date.now(),truck:c.truck};try{localStorage.setItem('rs_trk_'+P,JSON.stringify(sv))}catch(e){}}
      c.truck=sv.truck;
      box.innerHTML='<div class="trk"><div class="trk-h"><h3>🚚 '+esc(c.title)+'</h3><span class="trk-live"><i></i>Live (demo)</span></div>'
        +'<p class="trk-sub">'+esc(c.sub)+'</p>'
        +'<div class="rqsteps" id="'+P+'-st"><span>Truck assigned</span><span>On the way</span><span>Almost there</span><span>Arrived</span></div>'
        +'<div class="trk-stats"><div><b id="'+P+'-eta">—</b><span>Estimated arrival</span></div><div><b id="'+P+'-dist">—</b><span>Distance left</span></div><div><b id="'+P+'-stat">Starting…</b><span>Status</span></div></div>'
        +'<div class="trk-map" id="'+P+'-map" role="application" aria-label="Live map of the food truck"></div>'
        +'<p class="trk-id">🚚 '+esc(c.truck)+'</p>'
        +'<p class="fine">Prototype: the truck movement is simulated and sped up (about 10 minutes, and it keeps running if you leave this page). It will show the real driver location once connected to a GPS feed. Map tiles © Esri / OpenStreetMap contributors.</p></div>';
      if(typeof L==='undefined'){$(P+'-map').textContent='The map could not be loaded.';return}
      if(map){try{map.remove()}catch(e){}map=null}
      map=L.map(P+'-map',{zoomControl:false,maxZoom:18}).setView([c.from.lat,c.from.lng],13);
      var tl=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:18,attribution:'Tiles &copy; Esri'}).addTo(map),te=0,ok=0,sw=0;
      tl.on('tileload',function(){ok=1});
      tl.on('tileerror',function(){if(++te>=4&&!ok&&!sw){sw=1;map.removeLayer(tl);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; OpenStreetMap contributors'}).addTo(map)}});
      L.control.zoom({position:'bottomright'}).addTo(map);
      L.marker([c.to.lat,c.to.lng],{icon:pinIcon(c.toColor)}).bindTooltip(c.to.label,{permanent:true,direction:'bottom',offset:[0,6]}).addTo(map);
      L.circleMarker([c.from.lat,c.from.lng],{radius:8,color:'#fff',weight:3,fillColor:'#f97316',fillOpacity:1}).bindTooltip(c.from.label,{permanent:true,direction:'top'}).addTo(map);
      setTimeout(function(){if(map)map.invalidateSize()},150);
      var path,cum,total,dash=null,trail,truck,t0=sv.t0,steps=$(P+'-st').children,TXT=['Truck assigned','On the way','Almost there','Arrived'];
      function build(np,fit){
        path=np;cum=[0];
        for(var i=1;i<path.length;i++)cum.push(cum[i-1]+km({lat:path[i-1][0],lng:path[i-1][1]},{lat:path[i][0],lng:path[i][1]}));
        total=cum[cum.length-1]||0.01;
        if(dash)map.removeLayer(dash);
        dash=L.polyline(path,{color:'#94a3b8',weight:5,dashArray:'8 8',opacity:.8}).addTo(map);
        if(fit){map.invalidateSize();map.fitBounds(path,{padding:[50,50]})}
      }
      function tick(){
        if(!$(P+'-map')||!map){stop();return}
        var p=Math.min(1,(Date.now()-t0)/1000/DUR),d=p*total,i=1;
        while(i<cum.length-1&&cum[i]<d)i++;
        var f=Math.min(1,Math.max(0,(d-cum[i-1])/((cum[i]-cum[i-1])||1e-9))),a=path[i-1],b=path[i],pos=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f];
        truck.setLatLng(pos);trail.setLatLngs(path.slice(0,i).concat([pos]));
        var left=total-d,st=p>=1?3:(left<0.6||p>.85)?2:p>.02?1:0;
        $(P+'-eta').textContent=p>=1?'Arrived':Math.max(1,Math.ceil(DUR*(1-p)/60))+' min';
        $(P+'-dist').textContent=p>=1?'0 km':left.toFixed(1)+' km';
        $(P+'-stat').textContent=TXT[st];
        for(var k=0;k<4;k++)steps[k].className=k<st?'done':k===st?'on':'';
        if(p>=1){steps[3].className='done';stop()}
      }
      var line0=straight(c.from,c.to);
      build(line0,true);
      trail=L.polyline([line0[0]],{color:'#059669',weight:6}).addTo(map);
      truck=L.marker(line0[0],{icon:L.divIcon({className:'',html:'<div class="trkTruck">🚚</div>',iconSize:[44,44],iconAnchor:[22,22]}),zIndexOffset:900}).addTo(map);
      timer=setInterval(tick,100);tick();
      /* swap in the real road route as soon as it loads; the truck keeps its progress */
      route(c.from,c.to,function(np,real){if(real&&map&&$(P+'-map'))build(np,true)});
    }
    function reset(){stop();try{localStorage.removeItem('rs_trk_'+P)}catch(e){}}
    var t={start:start,stop:stop,reset:reset};window.RS_trk.push(t);return t;
  }
  function trkInfo(){var n=['Murugan K.','Selvam R.','Anitha P.'],i=Math.floor(Math.random()*n.length);return'Truck TN 38 BK '+(1000+Math.floor(Math.random()*8999))+' · Driver: '+n[i]+' (sample)'}
  /* Donor sees the truck coming to collect the food from them */
  var dTrk=makeTracker('dt',function(){
    var me=window.RS_donorLoc||{lat:11.007,lng:76.95},ngo=nearestNgo(me),from={lat:ngo.lat,lng:ngo.lng};
    if(km(me,ngo)>40)from={lat:me.lat+0.03,lng:me.lng-0.03}; /* demo: put the truck nearby if the NGO sample data is far away */
    var addr=($('d-addr').value||'').trim().replace(/\s+/g,' ').slice(0,90);
    return{title:'Track your pickup truck',sub:'A ReServe truck is on its way to collect your food'+(addr?' from '+addr:'')+'.',truck:trkInfo(),
      from:{lat:from.lat,lng:from.lng,label:'Truck starts here'},to:{lat:me.lat,lng:me.lng,label:'Your pickup point'},toColor:'#2eaa5c'};
  });
  /* NGO sees the truck bringing the donated food to them */
  function ngoCfg(){
    var home=EM.filter(function(x){return x.id===9})[0],don=EM.filter(function(x){return x.id===6})[0],src=window.RS_donorLoc;
    if(!src||km(src,home)>40)src={lat:don.lat,lng:don.lng};
    var nm=window.RS_ngoName||'your organization',what=window.RS_lastDonation||'sample donation: 150 meals';
    return{title:'Incoming food truck',sub:'A ReServe truck is bringing donated food ('+what+') to '+nm+'.',truck:trkInfo(),
      from:{lat:src.lat,lng:src.lng,label:'Donor pickup point'},to:{lat:home.lat,lng:home.lng,label:nm},toColor:'#1e6fd9'};
  }
  var nTrk=makeTracker('nt',ngoCfg),rTrk=makeTracker('nr',ngoCfg);

  /* NGO form */
  var fn=$('f-ngo'),advN;
  fn.addEventListener('submit',function(e){
    e.preventDefault();
    if(!done(basic(fn)))return;
    window.RS_ngoName=$('n-name').value.trim();fn.hidden=true;$('ok-ngo').hidden=false;fn.reset();
  });
  fn.addEventListener('input',function(e){var g=e.target.closest('.field');if(g)g.classList.remove('invalid')});

  /* NGO requirement details: four steps with live summary */
  var LISTS={
    ages:['Children (0-12 years)','Teenagers (13-17 years)','Adults (18-59 years)','Senior Citizens (60+ years)','Mixed Community'],
    foods:['Vegetarian','Non-Vegetarian','Sweets','Bakery Items','Fruits','Snacks','Beverages','Cooked Meals','Packaged Food','Others'],
    allergy:['Nuts','Dairy','Gluten','Eggs','Soy','Seafood','Sesame'],
    pack:['Individually Packed','Bulk Containers','Either Option']
  };
  var R={ages:[],foods:[],allergy:[],pack:[],cold:'',urg:'',dist:{}},rqI=0,rqTried=false,rqT={};
  function fillSel(id,ph,items){$(id).innerHTML='<option value="">'+ph+'</option>'+items.map(function(t){return'<option>'+t+'</option>'}).join('')}
  fillSel('rq-dur','Select duration',['Today Only','1 Week','2 Weeks','1 Month','Ongoing Requirement']);
  fillSel('rq-maxAge','Select a time limit',['Prepared within 4 hours','Prepared within 8 hours','Prepared within 12 hours','Prepared within 24 hours']);
  fillSel('rq-dry','Select capacity',['Less than 50 meals','50–100 meals','100–250 meals','250+ meals']);
  function grp(box,key,items,type,ex){
    var el=$(box);
    el.innerHTML=items.map(function(t){return'<label class="chip"><input type="'+type+'" name="rq-'+key+'" value="'+t+'"><span>'+t+'</span></label>'}).join('');
    el.addEventListener('change',function(e){
      var ins=[].slice.call(el.querySelectorAll('input')),v=e.target.value;
      if(type==='radio'){R[key]=v}else{
        var c=ins.filter(function(i){return i.checked}).map(function(i){return i.value});
        if(ex)c=(v===ex&&e.target.checked)?[ex]:c.filter(function(x){return x!==ex});
        ins.forEach(function(i){i.checked=c.indexOf(i.value)>-1});R[key]=c;
      }
      rqT[key]=1;rqRefresh();
    });
  }
  grp('g-ages','ages',LISTS.ages,'checkbox');grp('rq-g-foods','foods',LISTS.foods,'checkbox');
  grp('g-allergy','allergy',LISTS.allergy,'checkbox');
  grp('g-pack','pack',LISTS.pack,'checkbox','Either Option');grp('g-cold','cold',['Yes','No','Limited'],'radio');
  var URG=[['Low','🟢','Current supplies available.'],['Medium','🟡','May require donations soon.'],['High','🟠','Need additional food within a few days.'],['Emergency','🔴','Immediate food assistance required.']];
  $('g-urg').innerHTML=URG.map(function(u){return'<label class="urgc '+u[0].toLowerCase()+'"><input type="radio" name="rq-urg" value="'+u[0]+'"><span><b>'+u[1]+' '+u[0]+'</b><small>'+u[2]+'</small></span></label>'}).join('');
  $('g-urg').addEventListener('change',function(e){R.urg=e.target.value;rqT.urg=1;rqRefresh()});

  function v(id){return $(id).value.trim()}
  function rqErr(){
    var e={},d=[v('rq-dc'),v('rq-dt'),v('rq-da'),v('rq-ds')],sum=d.reduce(function(a,b){return a+(parseFloat(b)||0)},0);
    if(!(parseInt(v('rq-ppl'),10)>0))e.ppl=1;
    if(!(parseInt(v('rq-meals'),10)>0))e.meals=1;
    if(!v('rq-dur'))e.dur=1;
    if(!R.ages.length)e.ages=1;
    if(!R.foods.length)e.foods=1;
    if(!R.urg)e.urg=1;
    if(d.some(function(x){return x!==''})&&Math.round(sum)!==100)e.dist='Your percentages add up to '+Math.round(sum)+'%. They should total 100%.';
    return e;
  }
  var RQK=[['ppl','meals','dur','ages','dist'],['foods'],[],['urg']];
  function rqPct(){
    var n=[v('rq-ppl'),v('rq-meals'),v('rq-dur'),R.ages.length,R.foods.length,R.allergy.length||v('rq-notes'),v('rq-maxAge'),R.pack.length,R.cold,v('rq-dry'),R.urg].filter(Boolean).length;
    return Math.round(n/12*100);
  }
  function rqRefresh(){
    var e=rqErr();
    ['ppl','meals','dur','ages','foods','urg','dist'].forEach(function(k){
      var g=$('q-'+k),on=e[k]&&(rqTried||rqT[k]);g.classList.toggle('invalid',!!on);
      if(k==='dist'&&typeof e[k]==='string')g.querySelector('.err').textContent=e[k];
    });
    $('rs-ppl').textContent=v('rq-ppl')||'—';
    $('rs-meals').textContent=v('rq-meals')?v('rq-meals')+' per day':'—';
    $('rs-foods').textContent=R.foods.join(', ')||'—';
    $('rs-ages').textContent=R.ages.map(function(a){return a.split(' (')[0]}).join(', ')||'—';
    $('rs-allergy').textContent=R.allergy.join(', ')||'—';
    $('rs-urg').textContent=R.urg?URG.filter(function(u){return u[0]===R.urg})[0][1]+' '+R.urg:'—';
  }
  function rqGo(i){
    rqI=i;
    document.querySelectorAll('#f-req .rqpane').forEach(function(p){p.classList.toggle('on',+p.getAttribute('data-s')===i)});
    document.querySelectorAll('#rq-steps span').forEach(function(sp,n){sp.className=n<i?'done':n===i?'on':''});
    $('rq-back').style.visibility=i?'visible':'hidden';
    $('rq-next').textContent=i<3?'Next →':'Save Requirements & Start Receiving Donations';
    rqRefresh();
  }
  function rqOpen(){$('f-req').hidden=false;$('ok-req').hidden=true;$('rq-note').textContent='';rqTried=false;rqGo(0)}
  $('rq-next').addEventListener('click',function(){
    var e=rqErr(),bad=RQK[rqI].filter(function(k){return e[k]});
    if(bad.length){rqTried=true;rqRefresh();$('q-'+bad[0]).scrollIntoView({behavior:'smooth',block:'center'});return}
    rqTried=false;
    if(rqI<3){rqGo(rqI+1);window.scrollTo({top:0,behavior:'smooth'});return}
    $('f-req').hidden=true;$('ok-req').hidden=false;window.scrollTo({top:0,behavior:'smooth'});rTrk.reset();clearTimeout(window.RS_auto);window.RS_auto=setTimeout(function(){show('v-ntrack')},2500);
  });
  $('map-back').addEventListener('click',function(){document.querySelectorAll('.view').forEach(function(v){v.classList.toggle('on',v.id==='v-ngoreq')});window.scrollTo({top:0,behavior:'smooth'})});
  $('rq-back').addEventListener('click',function(){rqGo(rqI-1);window.scrollTo({top:0,behavior:'smooth'})});
  $('f-req').addEventListener('submit',function(e){e.preventDefault();$('rq-next').click()});
  $('f-req').addEventListener('input',rqRefresh);
  $('f-req').addEventListener('focusout',function(e){if(e.target.id)rqT[e.target.id.replace('rq-','')]=1;rqRefresh()});
  $('rq-upd').addEventListener('click',function(){rqOpen();window.scrollTo({top:0,behavior:'smooth'})});

  /* Site-wide progress bar */
  function phone(id){var d=$(id).value.replace(/\D/g,'');return d.length>=7&&d.length<=15}
  function filled(id){return $(id).value.trim()!==''}
  function updateProgress(){
    var cur=document.querySelector('.view.on'),id=cur?cur.id:'v-home',label='Start here: choose Food Donator or Charity / NGO',p=0;
    if(id==='v-verify'){
      label='Donor · Step 1 of 2: Verification';
      p=$('vSuccess').hidden?([/^\d{14}$/.test($('fssai').value.trim()),$('idType').value!=='',$('agree').checked].filter(Boolean).length/3)*40+10:50;
      if(!$('vSuccess').hidden)label='Donor · Verification submitted';
    }else if(id==='v-donor'){
      label='Donor · Step 2 of 2: Donation details';
      if(!$('ok-donor').hidden){p=100;label='Donor · All done, thank you'}
      else p=50+([filled('d-name'),filled('d-addr'),phone('d-phone'),fd.querySelectorAll('input[name=food]:checked').length>0,!!fd.querySelector('input[name=consent]:checked')].filter(Boolean).length/5)*50;
    }else if(id==='v-ngo'){
      label='Charity · Step 1 of 2: Registration';
      if(!$('ok-ngo').hidden){p=50;label='Charity · Registered'}
      else p=([filled('n-name'),filled('n-addr'),filled('n-city'),phone('n-phone')].filter(Boolean).length/4)*40+10;
    }else if(id==='v-map'){
      label='Charity · Donation map';p=100;}else if(id==='v-dtrack'){label='Donor · Live truck tracker';p=100;}else if(id==='v-ntrack'){label='Charity · Live truck tracker';p=100;
    }else if(id==='v-ngoreq'){
      label='Charity · Step 2 of 2: Requirement details';
      if(!$('ok-req').hidden){p=100;label='Charity · All done, thank you'}else p=50+rqPct()/2;
    }
    p=Math.round(p);
    $('gl').textContent=label;$('gpct').textContent=p+'%';$('gfill').style.width=p+'%';
    $('gprog').setAttribute('aria-valuenow',p);$('gprog').classList.toggle('half',p>=50);
  }
  ['input','change','click','submit'].forEach(function(ev){document.addEventListener(ev,function(){setTimeout(updateProgress,0)})});
  updateProgress();
})();
