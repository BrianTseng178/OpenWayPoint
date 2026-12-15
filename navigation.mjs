const hubTabs=[['focus','本週聚焦','/?tab=focus','m12 3 2.7 5.4 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6L3.3 9.3l6-.9z'],['topic','待討論','/?tab=topic','M21 11.5a7.5 7.5 0 0 1-7.5 7.5H4l2-4a7.5 7.5 0 1 1 15-3.5Z'],['task','待辦事項','/?tab=task','M5 4h14v16H5zM8 12l2.5 2.5L16 9'],['history','歷史紀錄','/?tab=history','M4 7h16v13H4zM3 4h18v3H3zM9 12h6']];
export function hubNav(active){
 return '<nav class="hub-tabs" aria-label="主要工作導覽">'+hubTabs.map(([key,label,href,path])=>'<a data-hub-tab="'+key+'" href="'+href+'"'+(active===key?' aria-current="page"':'')+'><svg class="nav-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>'+label+'</a>').join('')+'</nav>';
}
