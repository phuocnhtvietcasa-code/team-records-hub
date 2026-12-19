import type { Database } from "@/integrations/supabase/types";
import type { Employee, SalesRecord } from "./data";
import { calculateNetRevenue } from "./finance";

type KpiTarget = Database["public"]["Tables"]["kpi_targets"]["Row"];

export interface OfflineAppData {
  employees: Employee[];
  records: SalesRecord[];
  kpiTargets: KpiTarget[];
  exportedAt: string;
}

/**
 * Build a fully self-contained offline app as a single HTML file.
 * No network, no password: data is embedded as JSON and every edit is
 * persisted to the browser's localStorage. Finance formulas mirror
 * src/lib/finance.ts exactly.
 */
export function buildOfflineAppHtml(data: OfflineAppData): string {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vietcasa — Ứng dụng offline</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f5f4fa;color:#1f1d2b}
button{font:inherit;cursor:pointer}input,select{font:inherit}
.wrap{max-width:1200px;margin:0 auto;padding:20px}
.topnav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:16px}
.topnav button{border:0;background:#e9e5f5;color:#4a3a7a;padding:9px 16px;border-radius:99px;font-weight:600;font-size:14px}
.topnav button.on{background:linear-gradient(120deg,#2a1b5c,#4b2a9b);color:#fff}
.hero{background:linear-gradient(120deg,#2a1b5c,#4b2a9b);color:#fff;border-radius:20px;padding:28px;margin-bottom:20px}
.hero h1{margin:0 0 4px;font-size:20px}.hero .big{font-size:36px;font-weight:800;margin-top:12px}
.muted{opacity:.75;font-size:13px}.badge{display:inline-block;background:#ffffff2e;padding:3px 10px;border-radius:99px;font-size:12px;margin-top:10px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));margin-bottom:20px}
.card{background:#fff;border-radius:16px;padding:20px;box-shadow:0 4px 18px rgba(40,20,90,.08)}
.card .v{font-size:22px;font-weight:700;margin-top:6px}
h2{font-size:17px;margin:0 0 14px}
.bar{height:8px;background:#ece9f5;border-radius:9px;overflow:hidden;margin-top:6px}
.bar i{display:block;height:100%}
.row{margin-bottom:14px;font-size:14px}.row b{float:right}
.tbl{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{padding:8px 10px;border-bottom:1px solid #eee;text-align:left;white-space:nowrap}
th{background:#f7f5fc;font-weight:600}td.n,th.n{text-align:right}
.btn{border:0;border-radius:10px;padding:9px 16px;font-weight:600;background:linear-gradient(120deg,#2a1b5c,#4b2a9b);color:#fff}
.btn.ghost{background:#ece9f5;color:#4a3a7a}.btn.danger{background:#c0392b;color:#fff}
.btn.sm{padding:4px 10px;font-size:12px;border-radius:8px}
input[type=text],input[type=date],input[type=number],select{padding:9px 12px;border:1px solid #ddd;border-radius:10px;width:100%}
.fld{margin-bottom:10px}.fld label{display:block;font-size:12px;color:#6b6480;margin-bottom:4px}
.f2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.modal{position:fixed;inset:0;background:rgba(20,10,40,.45);display:flex;align-items:flex-start;justify-content:center;padding:40px 16px;z-index:10;overflow-y:auto}
.modal .box{background:#fff;border-radius:16px;padding:22px;width:100%;max-width:640px}
.calc{display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#f3f1fa;border-radius:10px;padding:12px;font-size:13px;margin:10px 0}
.calc b{display:block}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}
.chips button{border:1px solid #d9d3ec;background:#fff;border-radius:99px;padding:5px 12px;font-size:13px}
.chips button.on{background:#4b2a9b;color:#fff;border-color:#4b2a9b}
.donut{width:170px;height:170px;border-radius:50%;margin:0 auto;position:relative}
.donut::after{content:"";position:absolute;inset:40px;background:#fff;border-radius:50%}
.donutC{text-align:center;margin-top:-106px;position:relative;pointer-events:none}
.warn-o{color:#c0392b;font-weight:700}.warn-s{color:#b8860b;font-weight:700}.ok{color:#1e8449}
.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px}
.toolbar input{max-width:300px}
.foot{margin:24px 0;color:#8a84a0;font-size:12px;text-align:center}
@media(max-width:640px){.f2{grid-template-columns:1fr}.hero .big{font-size:28px}}
</style></head>
<body><div class="wrap" id="app"><p>Đang tải dữ liệu…</p></div>
<script>
var EMBED=${json};
var STORE_KEY="vietcasa-offline-v1";
function load(){try{var s=localStorage.getItem(STORE_KEY);if(s)return JSON.parse(s)}catch(e){}return JSON.parse(JSON.stringify(EMBED))}
function save(){try{localStorage.setItem(STORE_KEY,JSON.stringify(db))}catch(e){alert("Không lưu được vào trình duyệt: "+e.message)}}
var db=load();
var view="doanh-so",period="month",sel=null,search="",modal=null;

/* ===== Finance (mirrors src/lib/finance.ts) ===== */
var calculateNetRevenue=${calculateNetRevenue.toString()};
function netBefore(r){return calculateNetRevenue(r).net}
function netRevenue(r){return calculateNetRevenue(r).employee}
function companyRevenue(r){return calculateNetRevenue(r).company}
var formEmployeeNet=netRevenue,formCompanyNet=companyRevenue;
function debtAmount(r){return r.gross-r.discount+r.vat}
function remainingDebt(r){return debtAmount(r)-r.deposit-(r.payment_amount||0)}
function normalizedDebtStatus(r){var left=remainingDebt(r);if(debtAmount(r)===0&&r.deposit===0&&(r.payment_amount||0)===0)return"chua_thanh_toan";if(left<0)return"thua_tien";if(left===0)return"thanh_toan_du";if(r.debt_status==="thua_tien"||r.debt_status==="thanh_toan_du")return r.deposit+(r.payment_amount||0)>0?"thanh_toan_1_phan":"chua_thanh_toan";return r.debt_status}
function collected(r){return debtAmount(r)-remainingDebt(r)}
var COST_FIELDS=[["discount","Chiết khấu bán hàng"],["accessories","Tiền phụ kiện/dịch vụ"],["vat","Thuế GTGT"],["kts_commission","Hoa hồng KTS"],["project_cost","Chi phí công trình"]];
function costBreakdown(rs){var g=rs.reduce(function(s,r){return s+r.gross},0);return{gross:g,items:COST_FIELDS.map(function(f){var a=rs.reduce(function(s,r){return s+r[f[0]]},0);return{key:f[0],label:f[1],amount:a,pct:g>0?a/g*100:0}})}}
var DAY=86400000;
function sod(d){return new Date(d.getFullYear(),d.getMonth(),d.getDate())}
function parseDate(s){var p=s.split("-").map(Number);return new Date(p[0]||1970,(p[1]||1)-1,p[2]||1)}
function daysBetween(a,b){return Math.round((sod(b)-sod(a))/DAY)}
function periodStart(p,t){t=sod(t);if(p==="week"){var dow=(t.getDay()+6)%7;return new Date(t.getTime()-dow*DAY)}if(p==="month")return new Date(t.getFullYear(),t.getMonth(),1);if(p==="quarter")return new Date(t.getFullYear(),Math.floor(t.getMonth()/3)*3,1);if(p==="year")return new Date(t.getFullYear(),0,1);return null}
function inPeriod(ds,p,t){var s=periodStart(p,t);if(!s)return true;var d=parseDate(ds);if(p==="week"){var sat=new Date(s.getTime()+5*DAY);return d>=s&&d<=sat&&d.getDay()!==0}return d>=s&&d<=sod(t)}
function monthlyKpi(empId,year,month){var sc=db.kpiTargets.filter(function(t){return t.employee_id===empId&&t.target_year===year});var d=sc.find(function(t){return t.period==="month"&&t.period_no===month});if(d)return d.amount;var q=sc.find(function(t){return t.period==="quarter"&&t.period_no===Math.ceil(month/3)});if(q)return q.amount/3;var a=sc.find(function(t){return t.period==="year"});return a?a.amount/12:0}
var PERIODS=[["week","Tuần này"],["month","Tháng này"],["quarter","Quý này"],["year","Năm nay"],["all","Tất cả"]];
var DEBT_LABELS={chua_thanh_toan:"Chưa thanh toán",coc_30:"Cọc 30%",coc_50:"Cọc 50%",thanh_toan_1_phan:"Thanh toán 1 phần",thanh_toan_du:"Thanh toán đủ",thua_tien:"Thừa tiền",dang_tru_coc:"Đang trừ cọc"};
var NATURES={ca_nhan:"Cá nhân",cong_ty:"Công ty"};
var COLORS=["#6d3fd6","#e0533d","#e8a13a","#2f9e6e","#3a7bd5","#9b51e0","#d6336c"];

/* ===== Helpers ===== */
function esc(v){return String(v==null?"":v).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function m(n){return new Intl.NumberFormat("vi-VN").format(Math.round(n||0))+"đ"}
function dt(s){if(!s)return"";var p=s.slice(0,10).split("-");return p[2]+"/"+p[1]+"/"+p[0]}
function uid(){return "loc-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8)}
function empName(id){var e=db.employees.find(function(x){return x.id===id});return e?e.full_name:""}
function scopeEmps(){return sel===null?db.employees:db.employees.filter(function(e){return sel.indexOf(e.id)>-1})}
function scopedRecords(){var ids=scopeEmps().map(function(e){return e.id});return db.records.filter(function(r){return ids.indexOf(r.employee_id)>-1})}
function periodRecords(){var t=new Date();return scopedRecords().filter(function(r){return inPeriod(r.record_date,period,t)})}
function fmtInput(el){el.addEventListener("input",function(){var d=el.value.replace(/\\D/g,"").replace(/^0+(?=\\d)/,"");el.value=d.replace(/\\B(?=(\\d{3})+(?!\\d))/g,".")})}
function moneyVal(id){return Number(document.getElementById(id).value.replace(/\\D/g,""))||0}
function moneyField(id,label,val){return '<div class="fld"><label>'+label+'</label><input type="text" inputmode="numeric" id="'+id+'" value="'+new Intl.NumberFormat("vi-VN").format(Math.round(val||0))+'"></div>'}

/* ===== Render ===== */
var app=document.getElementById("app");
function render(){
  var h='<div class="topnav">'
    +[["doanh-so","Dashboard Doanh số"],["cong-no","Dashboard Công nợ"],["phieu","Phiếu doanh số"],["nhan-vien","Nhân viên"],["kpi","KPI & cài đặt"]].map(function(t){
      return '<button class="'+(view===t[0]?"on":"")+'" data-v="'+t[0]+'">'+t[1]+'</button>'}).join("")
    +'<button style="margin-left:auto" class="ghost" data-act="reset">Khôi phục dữ liệu gốc</button></div>';
  if(view==="doanh-so")h+=vDoanhSo();
  else if(view==="cong-no")h+=vCongNo();
  else if(view==="phieu")h+=vPhieu();
  else if(view==="nhan-vien")h+=vNhanVien();
  else h+=vKpi();
  h+='<p class="foot">Bản offline · Xuất lúc '+esc(new Date(db.exportedAt).toLocaleString("vi-VN"))+' · Dữ liệu lưu trên trình duyệt của máy này</p>';
  app.innerHTML=h+(modal?modalHtml():"");
  bind();
}
function filterBar(){
  var h='<div class="chips">'+PERIODS.map(function(p){return '<button class="'+(period===p[0]?"on":"")+'" data-p="'+p[0]+'">'+p[1]+'</button>'}).join("")+"</div>";
  h+='<div class="chips"><button class="'+(sel===null?"on":"")+'" data-emp="__all">Tất cả nhân viên</button>'
    +db.employees.map(function(e){var on=sel!==null&&sel.indexOf(e.id)>-1;return '<button class="'+(on?"on":"")+'" data-emp="'+e.id+'">'+esc(e.full_name)+'</button>'}).join("")+"</div>";
  return h;
}
function vDoanhSo(){
  var rs=periodRecords();
  var gross=rs.reduce(function(s,r){return s+r.gross},0),net=rs.reduce(function(s,r){return s+netBefore(r)},0),col=rs.reduce(function(s,r){return s+collected(r)},0),out=rs.reduce(function(netDebt,r){return netDebt+remainingDebt(r)},0);
  var cb=costBreakdown(rs);
  var h='<div class="hero"><h1>Dashboard Doanh số</h1><div class="muted">Bản offline · chỉnh sửa lưu ngay trên máy</div><div class="muted" style="margin-top:14px">Tổng doanh số</div><div class="big">'+m(gross)+'</div><span class="badge">'+rs.length+' phiếu</span></div>';
  h+=filterBar();
  h+='<div class="grid">'
    +[["Doanh thu thuần",m(net)],["Đã thu",m(col)],["Còn phải thu",m(out)],["Số phiếu",rs.length]].map(function(c){return '<div class="card"><div class="muted" style="opacity:.6">'+c[0]+'</div><div class="v">'+c[1]+'</div></div>'}).join("")+"</div>";
  h+='<div class="grid"><div class="card"><h2>Chi tiết chi phí</h2>'+cb.items.map(function(c,i){return '<div class="row">'+esc(c.label)+' <b>'+m(c.amount)+' · '+c.pct.toFixed(1)+'%</b><div class="bar"><i style="width:'+Math.min(100,c.pct)+'%;background:'+COLORS[i%COLORS.length]+'"></i></div></div>'}).join("")+"</div>";
  var year=new Date().getFullYear();
  var months=[];for(var i=0;i<12;i++)months.push(0);
  scopedRecords().forEach(function(r){var d=parseDate(r.record_date);if(d.getFullYear()===year)months[d.getMonth()]+=netBefore(r)});
  var mx=Math.max.apply(null,months.concat([1]));
  h+='<div class="card"><h2>Doanh thu thuần theo tháng ('+year+')</h2><div style="display:flex;align-items:flex-end;gap:6px;height:150px">'+months.map(function(v,i){return '<div style="flex:1;text-align:center"><div style="background:linear-gradient(180deg,#6d3fd6,#4b2a9b);border-radius:6px 6px 0 0;height:'+Math.max(2,Math.round(v/mx*120))+'px"></div><div style="font-size:11px;color:#8a84a0;margin-top:4px">T'+(i+1)+'</div></div>'}).join("")+"</div></div></div>";
  h+='<div class="grid"><div class="card"><h2>Doanh thu theo nhân viên</h2>'+scopeEmps().map(function(e,i){var ers=rs.filter(function(r){return r.employee_id===e.id});var v=ers.reduce(function(s,r){return s+netBefore(r)},0);var pct=net>0?v/net*100:0;return '<div class="row">'+esc(e.full_name)+' <b>'+m(v)+' · '+pct.toFixed(1)+'%</b><div class="bar"><i style="width:'+Math.min(100,pct)+'%;background:'+COLORS[i%COLORS.length]+'"></i></div></div>'}).join("")+"</div>";
  var tot=cb.items.reduce(function(s,c){return s+c.amount},0),acc=0,segs=cb.items.map(function(c,i){var from=tot>0?acc/tot*360:0;acc+=c.amount;var to=tot>0?acc/tot*360:0;return COLORS[i%COLORS.length]+" "+from+"deg "+to+"deg"}).join(",");
  h+='<div class="card"><h2>Tỷ trọng chi phí</h2><div class="donut" style="background:conic-gradient('+(segs||"#ece9f5 0deg 360deg")+')"></div><div class="donutC"><div class="muted" style="opacity:.6">Tổng chi phí</div><div style="font-weight:800;font-size:18px">'+m(tot)+'</div></div><div style="margin-top:70px">'+cb.items.map(function(c,i){return '<div class="row"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:'+COLORS[i%COLORS.length]+';margin-right:6px"></span>'+esc(c.label)+' <b>'+(tot>0?(c.amount/tot*100).toFixed(1):0)+'%</b></div>'}).join("")+"</div></div></div>";
  return h;
}
function vCongNo(){
  var rs=periodRecords();
  var out=rs.filter(function(r){return remainingDebt(r)>0});
  var totOut=rs.reduce(function(netDebt,r){return netDebt+remainingDebt(r)},0),col=rs.reduce(function(s,r){return s+collected(r)},0);
  var overpaid=rs.filter(function(r){return remainingDebt(r)<0}),overpaidTotal=overpaid.reduce(function(total,r){return total+remainingDebt(r)},0);
  var today=new Date(),overdue=0,soon=0,buckets=[0,0,0];
  out.forEach(function(r){var left=daysBetween(today,parseDate(r.due_date));if(left<0)overdue+=remainingDebt(r);else if(left<7)soon+=remainingDebt(r);var d=Math.max(daysBetween(parseDate(r.record_date),today),0);buckets[d<=30?0:d<=60?1:2]+=remainingDebt(r)});
  var h='<div class="hero"><h1>Dashboard Công nợ</h1><div class="muted">Bản offline</div><div class="muted" style="margin-top:14px">Tổng còn phải thu</div><div class="big">'+m(totOut)+'</div><span class="badge">'+out.length+' phiếu còn nợ</span></div>';
  h+=filterBar();
  h+='<div class="grid">'
    +[["Đã thu",m(col),""],["Quá hạn",m(overdue),"warn-o"],["Sắp đến hạn (7 ngày)",m(soon),"warn-s"]].map(function(c){return '<div class="card"><div class="muted" style="opacity:.6">'+c[0]+'</div><div class="v '+c[2]+'">'+c[1]+'</div></div>'}).join("")+"</div>";
  if(overpaid.length)h+='<p class="muted" style="margin:-8px 0 18px">Điều chỉnh thừa tiền: '+m(overpaidTotal)+' ('+overpaid.length+' phiếu); bảng dưới chỉ liệt kê phiếu còn nợ.</p>';
  var bmx=Math.max.apply(null,buckets.concat([1]));
  h+='<div class="card" style="margin-bottom:20px"><h2>Tuổi nợ</h2>'+[["0–30 ngày","#2f9e6e"],["31–60 ngày","#e8a13a"],["> 60 ngày","#e0533d"]].map(function(b,i){return '<div class="row">'+b[0]+' <b>'+m(buckets[i])+'</b><div class="bar"><i style="width:'+Math.round(buckets[i]/bmx*100)+'%;background:'+b[1]+'"></i></div></div>'}).join("")+"</div>";
  h+='<div class="card tbl"><h2>Phiếu còn công nợ</h2><table><tr><th>Ngày</th><th>Số phiếu</th><th>Nhân viên</th><th>Khách hàng</th><th class="n">Doanh số</th><th class="n">Còn phải thu</th><th>Hạn</th><th>Tình trạng</th></tr>'
    +out.sort(function(a,b){return a.due_date<b.due_date?-1:1}).map(function(r){var left=daysBetween(today,parseDate(r.due_date));var cls=left<0?"warn-o":left<7?"warn-s":"ok";var txt=left<0?"Quá hạn "+(-left)+" ngày":"Còn "+left+" ngày";return "<tr><td>"+dt(r.record_date)+"</td><td>"+esc(r.voucher_no)+"</td><td>"+esc(empName(r.employee_id))+"</td><td>"+esc(r.customer)+'</td><td class="n">'+m(r.gross)+'</td><td class="n">'+m(remainingDebt(r))+"</td><td>"+dt(r.due_date)+'</td><td class="'+cls+'">'+txt+"</td></tr>"}).join("")+"</table></div>";
  return h;
}
function vPhieu(){
  var t=search.toLowerCase();
  var rs=scopedRecords().filter(function(r){return !t||(r.voucher_no+" "+r.customer+" "+r.project+" "+empName(r.employee_id)).toLowerCase().indexOf(t)>-1})
    .sort(function(a,b){return a.record_date<b.record_date?1:-1});
  var h='<div class="toolbar"><input type="text" id="q" placeholder="Tìm khách hàng, công trình, số phiếu…" value="'+esc(search)+'"><button class="btn" data-act="new-rec">+ Thêm phiếu</button></div>';
  h+='<div class="card tbl"><h2>Phiếu doanh số ('+rs.length+')</h2><table><tr><th>Ngày</th><th>Số phiếu</th><th>Nhân viên</th><th>Khách hàng</th><th>Công trình</th><th class="n">Doanh số</th><th class="n">Thuần</th><th class="n">Còn nợ</th><th>Trạng thái</th><th></th></tr>'
    +rs.map(function(r){return "<tr><td>"+dt(r.record_date)+"</td><td>"+esc(r.voucher_no)+"</td><td>"+esc(empName(r.employee_id))+"</td><td>"+esc(r.customer)+"</td><td>"+esc(r.project)+'</td><td class="n">'+m(r.gross)+'</td><td class="n">'+m(netBefore(r))+'</td><td class="n">'+m(remainingDebt(r))+"</td><td>"+esc(DEBT_LABELS[r.debt_status]||r.debt_status)+'</td><td><button class="btn sm ghost" data-edit-rec="'+r.id+'">Sửa</button> <button class="btn sm danger" data-del-rec="'+r.id+'">Xóa</button></td></tr>'}).join("")+"</table></div>";
  return h;
}
function vNhanVien(){
  var h='<div class="toolbar"><button class="btn" data-act="new-emp">+ Thêm nhân viên</button></div>';
  h+='<div class="card tbl"><h2>Nhân viên ('+db.employees.length+')</h2><table><tr><th>Mã</th><th>Họ tên</th><th>Team</th><th>Vai trò</th><th class="n">Số phiếu</th><th class="n">Doanh số</th><th></th></tr>'
    +db.employees.map(function(e){var rs=db.records.filter(function(r){return r.employee_id===e.id});return "<tr><td>"+esc(e.code)+"</td><td>"+esc(e.full_name)+"</td><td>"+esc(e.team)+"</td><td>"+(e.team_role==="leader"?"Trưởng nhóm":"Thành viên")+'</td><td class="n">'+rs.length+'</td><td class="n">'+m(rs.reduce(function(s,r){return s+r.gross},0))+'</td><td><button class="btn sm ghost" data-edit-emp="'+e.id+'">Sửa</button> <button class="btn sm danger" data-del-emp="'+e.id+'">Xóa</button></td></tr>'}).join("")+"</table></div>";
  return h;
}
function vKpi(){
  var h='<div class="toolbar"><button class="btn" data-act="new-kpi">+ Thêm mục tiêu</button></div>';
  var now=new Date(),y=now.getFullYear(),mo=now.getMonth()+1;
  h+='<div class="grid">'
    +'<div class="card"><div class="muted" style="opacity:.6">KPI tháng '+mo+"/"+y+' — Công ty</div><div class="v">'+m(monthlyKpi(null,y,mo))+'</div></div>'
    +'<div class="card"><div class="muted" style="opacity:.6">Số mục tiêu đã đặt</div><div class="v">'+db.kpiTargets.length+"</div></div></div>";
  h+='<div class="card tbl"><h2>Mục tiêu KPI</h2><table><tr><th>Năm</th><th>Kỳ</th><th>Áp dụng cho</th><th class="n">Số tiền</th><th></th></tr>'
    +db.kpiTargets.slice().sort(function(a,b){return b.target_year-a.target_year}).map(function(t){
      var per=t.period==="month"?"Tháng "+t.period_no:t.period==="quarter"?"Quý "+t.period_no:"Cả năm";
      return "<tr><td>"+t.target_year+"</td><td>"+per+"</td><td>"+(t.employee_id?esc(empName(t.employee_id)):"Công ty")+'</td><td class="n">'+m(t.amount)+'</td><td><button class="btn sm ghost" data-edit-kpi="'+t.id+'">Sửa</button> <button class="btn sm danger" data-del-kpi="'+t.id+'">Xóa</button></td></tr>'}).join("")+"</table></div>";
  return h;
}

/* ===== Modals ===== */
function modalHtml(){
  if(modal.t==="rec")return recModal();
  if(modal.t==="emp")return empModal();
  return kpiModal();
}
function recModal(){
  var r=modal.r||{record_date:new Date().toISOString().slice(0,10),voucher_no:"",employee_id:db.employees[0]?db.employees[0].id:"",customer:"",project:"",gross:0,discount:0,accessories:0,vat:0,kts_commission:0,project_cost:0,nature:"ca_nhan",deposit:0,due_date:new Date(Date.now()+30*DAY).toISOString().slice(0,10),debt_status:"chua_thanh_toan"};
  var h='<div class="modal"><div class="box"><h2>'+(modal.r?"Sửa phiếu":"Thêm phiếu")+'</h2><form id="f-rec"><div class="f2">'
    +'<div class="fld"><label>Ngày ghi nhận</label><input type="date" id="r-date" required value="'+r.record_date+'"></div>'
    +'<div class="fld"><label>Số phiếu</label><input type="text" id="r-voucher" required pattern="[A-Za-z0-9\\-_/]+" value="'+esc(r.voucher_no)+'"></div>'
    +'<div class="fld"><label>Nhân viên</label><select id="r-emp">'+db.employees.map(function(e){return '<option value="'+e.id+'"'+(e.id===r.employee_id?" selected":"")+">"+esc(e.full_name)+"</option>"}).join("")+"</select></div>"
    +'<div class="fld"><label>Tính chất</label><select id="r-nature">'+Object.keys(NATURES).map(function(k){return '<option value="'+k+'"'+(k===r.nature?" selected":"")+">"+NATURES[k]+"</option>"}).join("")+"</select></div>"
    +'<div class="fld"><label>Tên khách hàng</label><input type="text" id="r-customer" required value="'+esc(r.customer)+'"></div>'
    +'<div class="fld"><label>Công trình</label><input type="text" id="r-project" value="'+esc(r.project)+'"></div>'
    +moneyField("r-gross","Doanh số tổng",r.gross)+moneyField("r-discount","Chiết khấu bán hàng",r.discount)
    +moneyField("r-accessories","Tiền phụ kiện / Dịch vụ",r.accessories)+moneyField("r-vat","Thuế GTGT",r.vat)
    +moneyField("r-kts","Hoa hồng KTS",r.kts_commission)+moneyField("r-cost","Chi phí công trình",r.project_cost)
    +moneyField("r-deposit","Tiền cọc",r.deposit)
    +'<div class="fld"><label>Hạn thanh toán</label><input type="date" id="r-due" required value="'+r.due_date+'"></div>'
    +'<div class="fld" style="grid-column:1/-1"><label>Trạng thái công nợ</label><select id="r-status">'+Object.keys(DEBT_LABELS).map(function(k){return '<option value="'+k+'"'+(k===r.debt_status?" selected":"")+">"+DEBT_LABELS[k]+"</option>"}).join("")+"</select></div>"
    +'</div><div class="calc" id="r-calc"></div>'
    +'<div style="display:flex;gap:8px"><button class="btn" style="flex:1">Lưu phiếu</button><button type="button" class="btn ghost" data-act="close">Hủy</button></div></form></div></div>';
  return h;
}
function recCalc(){
  var el=document.getElementById("r-calc");if(!el)return;
  var r={gross:moneyVal("r-gross"),discount:moneyVal("r-discount"),accessories:moneyVal("r-accessories"),vat:moneyVal("r-vat"),kts_commission:moneyVal("r-kts"),project_cost:moneyVal("r-cost"),nature:document.getElementById("r-nature").value,deposit:moneyVal("r-deposit"),payment_amount:document.getElementById("r-payment")?moneyVal("r-payment"):modal&&modal.r?modal.r.payment_amount||0:0,debt_status:document.getElementById("r-status").value};
  r.debt_status=normalizedDebtStatus(r);document.getElementById("r-status").value=r.debt_status;
  el.innerHTML="<div>DT thuần nhân viên<b>"+m(formEmployeeNet(r))+"</b></div><div>DT thuần công ty<b>"+m(formCompanyNet(r))+"</b></div><div>Công nợ<b>"+m(debtAmount(r))+"</b></div><div>Công nợ còn lại<b>"+m(remainingDebt(r))+"</b></div>";
}
function empModal(){
  var e=modal.e||{code:"",full_name:"",team:"",team_role:"member",department:"",position:"",monthly_target:0};
  return '<div class="modal"><div class="box"><h2>'+(modal.e?"Sửa nhân viên":"Thêm nhân viên")+'</h2><form id="f-emp"><div class="f2">'
    +'<div class="fld"><label>Mã nhân viên</label><input type="text" id="e-code" required value="'+esc(e.code)+'"></div>'
    +'<div class="fld"><label>Họ tên</label><input type="text" id="e-name" required value="'+esc(e.full_name)+'"></div>'
    +'<div class="fld"><label>Team</label><input type="text" id="e-team" value="'+esc(e.team)+'"></div>'
    +'<div class="fld"><label>Vai trò trong team</label><select id="e-role"><option value="member"'+(e.team_role!=="leader"?" selected":"")+'>Thành viên</option><option value="leader"'+(e.team_role==="leader"?" selected":"")+'>Trưởng nhóm</option></select></div>'
    +'<div class="fld"><label>Phòng ban</label><input type="text" id="e-dept" value="'+esc(e.department)+'"></div>'
    +'<div class="fld"><label>Chức vụ</label><input type="text" id="e-pos" value="'+esc(e.position)+'"></div>'
    +moneyField("e-target","Mục tiêu tháng (legacy)",e.monthly_target)
    +'</div><div style="display:flex;gap:8px"><button class="btn" style="flex:1">Lưu nhân viên</button><button type="button" class="btn ghost" data-act="close">Hủy</button></div></form></div></div>';
}
function kpiModal(){
  var t=modal.k||{target_year:new Date().getFullYear(),period:"month",period_no:new Date().getMonth()+1,employee_id:null,amount:0};
  return '<div class="modal"><div class="box"><h2>'+(modal.k?"Sửa mục tiêu":"Thêm mục tiêu KPI")+'</h2><form id="f-kpi"><div class="f2">'
    +'<div class="fld"><label>Năm</label><input type="number" id="k-year" required value="'+t.target_year+'"></div>'
    +'<div class="fld"><label>Kỳ</label><select id="k-period">'+[["month","Tháng"],["quarter","Quý"],["year","Cả năm"]].map(function(p){return '<option value="'+p[0]+'"'+(p[0]===t.period?" selected":"")+">"+p[1]+"</option>"}).join("")+"</select></div>"
    +'<div class="fld"><label>Số kỳ (tháng 1–12 / quý 1–4)</label><input type="number" id="k-no" min="0" max="12" value="'+t.period_no+'"></div>'
    +'<div class="fld"><label>Áp dụng cho</label><select id="k-emp"><option value="">Công ty</option>'+db.employees.map(function(e){return '<option value="'+e.id+'"'+(e.id===t.employee_id?" selected":"")+">"+esc(e.full_name)+"</option>"}).join("")+"</select></div>"
    +moneyField("k-amount","Số tiền mục tiêu",t.amount)
    +'</div><div style="display:flex;gap:8px"><button class="btn" style="flex:1">Lưu mục tiêu</button><button type="button" class="btn ghost" data-act="close">Hủy</button></div></form></div></div>';
}

/* ===== Events ===== */
function bind(){
  app.querySelectorAll("[data-v]").forEach(function(b){b.onclick=function(){view=b.getAttribute("data-v");render()}});
  app.querySelectorAll("[data-p]").forEach(function(b){b.onclick=function(){period=b.getAttribute("data-p");render()}});
  app.querySelectorAll("[data-emp]").forEach(function(b){b.onclick=function(){var id=b.getAttribute("data-emp");
    if(id==="__all"){sel=null}else{if(sel===null)sel=db.employees.map(function(e){return e.id});var i=sel.indexOf(id);if(i>-1)sel.splice(i,1);else sel.push(id)}render()}});
  var q=document.getElementById("q");if(q){q.oninput=function(){search=q.value;var pos=q.selectionStart;render();var nq=document.getElementById("q");nq.focus();nq.setSelectionRange(pos,pos)}}
  app.querySelectorAll("[data-act]").forEach(function(b){b.onclick=function(){var a=b.getAttribute("data-act");
    if(a==="reset"){if(confirm("Khôi phục dữ liệu gốc lúc xuất file? Mọi thay đổi trên máy sẽ mất.")){db=JSON.parse(JSON.stringify(EMBED));save();render()}}
    else if(a==="close"){modal=null;render()}
    else if(a==="new-rec"){modal={t:"rec"};render()}
    else if(a==="new-emp"){modal={t:"emp"};render()}
    else if(a==="new-kpi"){modal={t:"kpi"};render()}}});
  app.querySelectorAll("[data-edit-rec]").forEach(function(b){b.onclick=function(){modal={t:"rec",r:db.records.find(function(r){return r.id===b.getAttribute("data-edit-rec")})};render()}});
  app.querySelectorAll("[data-del-rec]").forEach(function(b){b.onclick=function(){if(confirm("Xóa phiếu này?")){db.records=db.records.filter(function(r){return r.id!==b.getAttribute("data-del-rec")});save();render()}}});
  app.querySelectorAll("[data-edit-emp]").forEach(function(b){b.onclick=function(){modal={t:"emp",e:db.employees.find(function(e){return e.id===b.getAttribute("data-edit-emp")})};render()}});
  app.querySelectorAll("[data-del-emp]").forEach(function(b){b.onclick=function(){var id=b.getAttribute("data-del-emp");var n=db.records.filter(function(r){return r.employee_id===id}).length;
    if(n>0){alert("Không xóa được: nhân viên còn "+n+" phiếu. Hãy xóa hoặc chuyển phiếu trước.");return}
    if(confirm("Xóa nhân viên này?")){db.employees=db.employees.filter(function(e){return e.id!==id});db.kpiTargets=db.kpiTargets.filter(function(t){return t.employee_id!==id});save();render()}}});
  app.querySelectorAll("[data-edit-kpi]").forEach(function(b){b.onclick=function(){modal={t:"kpi",k:db.kpiTargets.find(function(t){return t.id===b.getAttribute("data-edit-kpi")})};render()}});
  app.querySelectorAll("[data-del-kpi]").forEach(function(b){b.onclick=function(){if(confirm("Xóa mục tiêu này?")){db.kpiTargets=db.kpiTargets.filter(function(t){return t.id!==b.getAttribute("data-del-kpi")});save();render()}}});
  ["r-gross","r-discount","r-accessories","r-vat","r-kts","r-cost","r-deposit","r-payment","e-target","k-amount"].forEach(function(id){var el=document.getElementById(id);if(el){fmtInput(el);if(id[0]==="r")el.addEventListener("input",recCalc)}});
  var rn=document.getElementById("r-nature");if(rn)rn.onchange=recCalc;recCalc();
  var fr=document.getElementById("f-rec");
  if(fr)fr.onsubmit=function(ev){ev.preventDefault();
    var v={record_date:document.getElementById("r-date").value,voucher_no:document.getElementById("r-voucher").value,employee_id:document.getElementById("r-emp").value,customer:document.getElementById("r-customer").value,project:document.getElementById("r-project").value,gross:moneyVal("r-gross"),discount:moneyVal("r-discount"),accessories:moneyVal("r-accessories"),vat:moneyVal("r-vat"),kts_commission:moneyVal("r-kts"),project_cost:moneyVal("r-cost"),nature:document.getElementById("r-nature").value,deposit:moneyVal("r-deposit"),payment_amount:document.getElementById("r-payment")?moneyVal("r-payment"):modal.r?modal.r.payment_amount||0:0,due_date:document.getElementById("r-due").value,debt_status:document.getElementById("r-status").value};
    v.debt_status=normalizedDebtStatus(v);
    if(modal.r){Object.assign(modal.r,v)}else{db.records.push(Object.assign({id:uid(),created_at:new Date().toISOString(),created_by:null},v))}
    modal=null;save();render()};
  var fe=document.getElementById("f-emp");
  if(fe)fe.onsubmit=function(ev){ev.preventDefault();
    var v={code:document.getElementById("e-code").value,full_name:document.getElementById("e-name").value,team:document.getElementById("e-team").value.trim(),team_role:document.getElementById("e-role").value,department:document.getElementById("e-dept").value,position:document.getElementById("e-pos").value,monthly_target:moneyVal("e-target")};
    if(modal.e){Object.assign(modal.e,v)}else{db.employees.push(Object.assign({id:uid(),created_at:new Date().toISOString(),user_id:null},v))}
    modal=null;save();render()};
  var fk=document.getElementById("f-kpi");
  if(fk)fk.onsubmit=function(ev){ev.preventDefault();
    var p=document.getElementById("k-period").value;var no=Number(document.getElementById("k-no").value)||1;if(p==="year")no=0;
    var v={target_year:Number(document.getElementById("k-year").value),period:p,period_no:no,employee_id:document.getElementById("k-emp").value||null,amount:moneyVal("k-amount")};
    if(modal.k){Object.assign(modal.k,v)}else{db.kpiTargets.push(Object.assign({id:uid(),created_at:new Date().toISOString()},v))}
    modal=null;save();render()};
}
render();
</script></body></html>`;
}
