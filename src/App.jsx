import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { beginCell } from '@ton/core';
import {
  Activity, ArrowDownToLine, ArrowUpRight, Check, ChevronRight, CircleHelp,
  Clock3, Coins, Copy, Cpu, Gift, Home, Layers3, ListChecks, Menu, Pickaxe,
  ShieldCheck, Sparkles, Trophy, Users, Wallet, Zap, Plus, Pencil, Trash2,
  ExternalLink, CheckCircle2, Clock3 as ClockIcon, XCircle, Save, CalendarCheck, RotateCw, Info
} from 'lucide-react';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const nav = [
  { id:'home', label:'Home', icon:Home }, { id:'rigs', label:'Rigs', icon:Cpu },
  { id:'daily', label:'Daily', icon:Gift }, { id:'contest', label:'Contest', icon:Trophy },
  { id:'more', label:'More', icon:Menu }, { id:'about', label:'About', icon:Info },
];
const styles = {
  Nebula:['mint','N','STARTER'], Vortex:['cyan','V','ADVANCED'], Titan:['lime','T','PRO'],
  Pulsar:['green','P','ELITE'], Obsidian:['gold','O','ULTIMATE']
};
const fmt = (n,d=4) => Number(n || 0).toLocaleString('en-US',{maximumFractionDigits:d});

const COMMUNITY_TASKS = [
  {id:'hydra-news',title:'Join HYDRA News',description:'Join the official HYDRA news channel.',task_url:'https://t.me/HYDRA_NEWS_APP',reward_amount:10},
  {id:'crypto-clarity',title:'Join CryptoClarity News',description:'Join the CryptoClarity News channel.',task_url:'https://t.me/CryptoClarity_News',reward_amount:10},
  {id:'hydra-community',title:'Join HYDRA Community',description:'Join the HYDRA community group.',task_url:'https://t.me/+2bZtMe66OfI3Njk1',reward_amount:10},
];
const CHECKIN_REWARDS = [1,1.5,2,2.5,3,3.5,4];
const PROMO_CODES = ['F5YH76JU8','48FGJUD49','6RJN87TY4','4IDRG587Y','TG6Y7HUJ8'];
const PROMO_REWARD = 3.5;
const PROMO_GROUP_URL = 'https://t.me/+2bZtMe66OfI3Njk1';
const newUuid = () => window.crypto?.randomUUID ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16);});
const cloudGet = (key) => new Promise(resolve => {
  const fallback = () => { try { resolve(window.localStorage.getItem(key)); } catch { resolve(null); } };
  const cloud = window.Telegram?.WebApp?.CloudStorage;
  if (!cloud?.getItem) return fallback();
  cloud.getItem(`${key}_manifest`, (manifestError, manifestValue) => {
    if (!manifestError && manifestValue) {
      try {
        const manifest = JSON.parse(manifestValue);
        if (Number.isInteger(manifest.count) && manifest.count > 0 && manifest.count <= 64) {
          const chunks = Array.from({length:manifest.count},(_,index)=>new Promise(done=>cloud.getItem(`${key}_chunk_${index}`,(err,value)=>done(err?null:value))));
          Promise.all(chunks).then(parts => parts.every(part=>typeof part==='string') ? resolve(parts.join('')) : fallback());
          return;
        }
      } catch { /* Try the legacy single-key value below. */ }
    }
    cloud.getItem(key, (err, value) => (!err && value) ? resolve(value) : fallback());
  });
});
const cloudSet = (key, value) => new Promise(resolve => {
  const fallback = () => { try { window.localStorage.setItem(key, value); resolve(true); } catch { resolve(false); } };
  const cloud = window.Telegram?.WebApp?.CloudStorage;
  if (!cloud?.setItem) return fallback();
  // Telegram CloudStorage values have a per-item size limit. Split the JSON into
  // small chunks and publish the manifest only after every chunk was saved.
  const chunkSize = 3000;
  const chunks = [];
  for (let offset=0; offset<value.length; offset+=chunkSize) chunks.push(value.slice(offset,offset+chunkSize));
  if (!chunks.length) chunks.push('');
  let index = 0;
  const saveNext = () => {
    if (index >= chunks.length) {
      cloud.setItem(`${key}_manifest`,JSON.stringify({count:chunks.length}),err=>err?fallback():resolve(true));
      return;
    }
    const current = index++;
    cloud.setItem(`${key}_chunk_${current}`,chunks[current],err=>err?fallback():saveNext());
  };
  saveNext();
});
const makeDailyState = (state, now=Date.now()) => {
  const lastCheckin = state?.lastCheckinAt ? new Date(state.lastCheckinAt).getTime() : 0;
  const lastSpin = state?.lastSpinAt ? new Date(state.lastSpinAt).getTime() : 0;
  const streak = lastCheckin && now > lastCheckin + 48*3600000 ? 0 : Number(state?.checkinStreak || 0);
  return {
    checkin_streak: streak,
    checkin_available: !lastCheckin || now >= lastCheckin + 24*3600000,
    checkin_next_at: lastCheckin ? new Date(lastCheckin + 24*3600000).toISOString() : null,
    spin_available: !lastSpin || now >= lastSpin + 24*3600000,
    spin_next_at: lastSpin ? new Date(lastSpin + 24*3600000).toISOString() : null,
  };
};

function App(){
  const [page,setPage]=useState('home'), [subPage,setSubPage]=useState('');
  const [rigs,setRigs]=useState([]), [me,setMe]=useState(null), [mining,setMining]=useState({daily_rate:0,unclaimed:0});
  const [referrals,setReferrals]=useState(null), [tasks,setTasks]=useState(COMMUNITY_TASKS), [userTasks,setUserTasks]=useState([]);
  const [cloudData,setCloudData]=useState(null), [history,setHistory]=useState([]), [withdrawAmount,setWithdrawAmount]=useState('');
  const [isAdmin,setIsAdmin]=useState(false), [contestSubmissions,setContestSubmissions]=useState([]);
  const [postUrl,setPostUrl]=useState(''), [specialPostUrl,setSpecialPostUrl]=useState(''), [notice,setNotice]=useState(''), [loading,setLoading]=useState(true), [busy,setBusy]=useState(false);
  const [claimed,setClaimed]=useState(0), [apiError,setApiError]=useState('');
  const [daily,setDaily]=useState(null), [dailyBusy,setDailyBusy]=useState(false), [spinAnimating,setSpinAnimating]=useState(false), [spinResult,setSpinResult]=useState(null), [wheelRotation,setWheelRotation]=useState(0);
  const [loadingMessage,setLoadingMessage]=useState(0), [clockNow,setClockNow]=useState(Date.now());
  const [tonConnectUI] = useTonConnectUI();
  const tonWallet = useTonWallet();
  const [walletVerified,setWalletVerified]=useState(false), [walletBusy,setWalletBusy]=useState(false);
  const [pendingPayment,setPendingPayment]=useState(null), [paymentBusy,setPaymentBusy]=useState(false);
  const webApp = window.Telegram?.WebApp;
  const initData = webApp?.initData || '';
  const telegramUser = webApp?.initDataUnsafe?.user;
  const cloudKey = `hydra_account_state_${telegramUser?.id || 'guest'}`;
  const authHeaders = useMemo(()=>initData ? {Authorization:`tma ${initData}`} : {},[initData]);
  const showNotice = msg => { setNotice(msg); window.setTimeout(()=>setNotice(''),3500); };
  const request = useCallback(async(path, options={})=>{
    if(!API_BASE)throw new Error('Backend URL is not configured. Set VITE_API_BASE_URL in the frontend environment.');
    const response=await fetch(`${API_BASE}${path}`,{...options,headers:{'Content-Type':'application/json',...authHeaders,...(options.headers||{})}});
    const data=await response.json().catch(()=>({detail:`HTTP ${response.status}`}));
    if(!response.ok) throw new Error(data.detail || data.message || `Request failed (${response.status})`);
    return data;
  },[authHeaders]);

  const refresh=useCallback(async()=>{
    const loadStartedAt=Date.now();
    if(!initData){setLoading(false);setApiError('Open HYDRA from its Telegram bot to sign in.');return;}
    try{
      setApiError('');
      const auth=await request('/auth/telegram',{method:'POST',body:JSON.stringify({init_data:initData})});
      const [rigData,walletData,confirmedData,contestData,withdrawalData,historyData]=await Promise.all([
        request('/rigs'),request('/wallet'),request('/payments/confirmed'),request('/contest/mine'),request('/withdrawals'),request('/history')
      ]);
      const catalogue=rigData.rigs||[];
      setRigs(catalogue);
      setIsAdmin(!!auth.is_admin);
      setTasks(COMMUNITY_TASKS);
      setReferrals({referral_code:String(telegramUser?.id||''),referrals:[]});

      const raw=await cloudGet(cloudKey);
      let saved=null;
      try{saved=raw?JSON.parse(raw):null;}catch{saved=null;}
      const now=Date.now();
      let next=saved&&typeof saved==='object'?{...saved}:null;
      if(!next){
        const free=catalogue.find(r=>r.name==='Free Miner');
        const owned=free?[{rig_id:free.id,name:free.name,mining_rate:Number(free.mining_rate||0),price_ton:Number(free.price_ton||0),purchased_at:new Date(now).toISOString(),instance_key:`free-${telegramUser?.id||'user'}`}]:[];
        next={balance:0,ownedRigs:owned,lastMiningAt:now,lastKnownDailyRate:owned.reduce((a,r)=>a+Number(r.mining_rate||0),0),unclaimedCarry:0,checkinStreak:0,lastCheckinAt:null,lastSpinAt:null,completedCommunityTasks:[],referralCache:null,purchasedPaymentIds:[],contestRewardAppliedIds:[],withdrawalDebitIds:[],withdrawalRefundIds:[]};
      }
      if(!Array.isArray(next.ownedRigs)){
        const legacyRate=Number(next.lastKnownDailyRate||0);
        next.ownedRigs=legacyRate>0?[{rig_id:'legacy',name:'Previously saved mining power',mining_rate:legacyRate,price_ton:0,purchased_at:new Date(now).toISOString(),instance_key:'legacy'}]:[];
      }
      const oldRate=Number(next.lastKnownDailyRate??next.ownedRigs.reduce((a,r)=>a+Number(r.mining_rate||0),0));
      const previousAt=Number(next.lastMiningAt||now);
      next.unclaimedCarry=Number(next.unclaimedCarry||0)+Math.max(0,now-previousAt)*oldRate/86400000;
      next.lastMiningAt=now;

      // Recover a verified TON purchase if the app closed before it was saved locally.
      const appliedPayments=new Set(next.purchasedPaymentIds||[]);
      const paymentAcks=[];
      for(const payment of confirmedData.payments||[]){
        if(appliedPayments.has(payment.id)){paymentAcks.push(payment.id);continue;}
        const rig=catalogue.find(r=>Number(r.id)===Number(payment.rig_id));
        const rigName=rig?.name||payment.rig_name;
        const rigRate=Number(rig?.mining_rate??payment.mining_rate??0);
        for(let i=0;i<Number(payment.quantity||1);i++)next.ownedRigs.push({rig_id:payment.rig_id,name:rigName,mining_rate:rigRate,price_ton:Number(rig?.price_ton??payment.price_ton??0),purchased_at:payment.verified_at||new Date(now).toISOString(),payment_id:payment.id,instance_key:`${payment.id}-${i}`});
        appliedPayments.add(payment.id);
        paymentAcks.push(payment.id);
      }
      next.purchasedPaymentIds=[...appliedPayments];
      if(next.pendingPaymentIntent&&appliedPayments.has(next.pendingPaymentIntent.id))next.pendingPaymentIntent=null;
      const newRate=next.ownedRigs.reduce((a,r)=>a+Number(r.mining_rate||0),0);
      next.lastKnownDailyRate=newRate;

      // Approved contest rewards are copied into this user's CloudStorage once.
      const appliedContest=new Set(next.contestRewardAppliedIds||[]);
      for(const submission of contestData.submissions||[]){
        if(submission.status==='approved'&&!appliedContest.has(submission.id)){
          next.balance=Number(next.balance||0)+Number(submission.reward_amount||0);
          appliedContest.add(submission.id);
        }
      }
      next.contestRewardAppliedIds=[...appliedContest];

      // Rejected withdrawal requests are refunded locally once; backend stores status only.
      const refunded=new Set(next.withdrawalRefundIds||[]);
      const debited=new Set(next.withdrawalDebitIds||[]);
      for(const withdrawal of withdrawalData.withdrawals||[]){
        if(!debited.has(withdrawal.id)){
          if(withdrawal.status==='pending'||withdrawal.status==='paid'||withdrawal.status==='rejected'){
            next.balance=Math.max(0,Number(next.balance||0)-Number(withdrawal.amount||0));
            debited.add(withdrawal.id);
          }
        }
        if(withdrawal.status==='rejected'&&!refunded.has(withdrawal.id)){
          next.balance=Number(next.balance||0)+Number(withdrawal.amount||0);
          refunded.add(withdrawal.id);
        }
      }
      next.withdrawalDebitIds=[...debited];
      next.withdrawalRefundIds=[...refunded];
      next.referralCache={referral_code:String(telegramUser?.id||''),referrals:[]};
      const cloudSaved=await cloudSet(cloudKey,JSON.stringify(next));
      if(!cloudSaved)throw new Error('Could not save account data to Telegram CloudStorage or local storage.');
      for(const paymentId of paymentAcks){request(`/payments/${paymentId}/ack`,{method:'POST'}).catch(err=>console.warn('Payment acknowledgement will retry:',err));}
      setCloudData(next);
      setPendingPayment(next.pendingPaymentIntent||null);
      setMe({...(auth.user||telegramUser||{}),wallet_address:walletData.wallet?.wallet_address||null,wallet_verified_at:walletData.wallet?.verified_at||null,rigs:next.ownedRigs});
      setWalletVerified(!!walletData.wallet?.verified_at&&!!tonWallet?.account?.address&&walletData.wallet.wallet_address===tonWallet.account.address);
      setMining({daily_rate:newRate,unclaimed:Number(next.unclaimedCarry||0)});
      setUserTasks((next.completedCommunityTasks||[]).map(id=>({task_id:id,status:'completed'})));
      setDaily(makeDailyState(next,now));
      setHistory(historyData.history||[]);
      if(next.pendingPaymentIntent&&!appliedPayments.has(next.pendingPaymentIntent.id)){
        const pendingId=next.pendingPaymentIntent.id;
        request('/payments/verify',{method:'POST',body:JSON.stringify({payment_intent_id:pendingId})})
          .then(result=>{if(result.status==='verified')refresh();})
          .catch(err=>console.warn('Pending payment check will retry from the rig screen:',err));
      }
    }catch(e){setApiError(e.message);}
    finally{window.setTimeout(()=>setLoading(false),Math.max(0,900-(Date.now()-loadStartedAt)));}
  },[initData,request,telegramUser,tonWallet,cloudKey]);
  useEffect(()=>{webApp?.ready?.();webApp?.expand?.();refresh();},[refresh,webApp]);
  useEffect(()=>{if(!loading)return;const labels=['Loading your balance…','Loading mining rigs…','Loading community tasks…','Loading referral code…','Preparing your HYDRA account…'];const timer=window.setInterval(()=>setLoadingMessage(v=>(v+1)%labels.length),1100);return()=>window.clearInterval(timer);},[loading]);
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{
    if(!cloudData)return;
    const now=clockNow;
    const elapsed=Math.max(0,now-Number(cloudData.lastMiningAt||now));
    setMining(v=>({...v,unclaimed:Number(cloudData.unclaimedCarry||0)+(Number(cloudData.lastKnownDailyRate??v.daily_rate)||0)*elapsed/86400000}));
    setDaily(makeDailyState(cloudData,now));
  },[clockNow,cloudData]);
  useEffect(()=>{
    if(tonWallet?.account?.address && me?.wallet_verified_at){
      setWalletVerified(me.wallet_address===tonWallet.account.address);
    } else if(!tonWallet){setWalletVerified(false);}
  },[tonWallet,me?.wallet_address,me?.wallet_verified_at]);

  useEffect(()=>{
    if(!tonWallet)return;
    const item=tonWallet.connectItems?.tonProof;
    if(!item)return; // A restored connection has no fresh proof; require an explicit reconnect.
    if(!('proof' in item)){
      setWalletVerified(false);
      showNotice('This wallet does not support TON proof. Please choose a compatible wallet.');
      tonConnectUI.disconnect().catch(()=>{});
      return;
    }
    let cancelled=false;
    (async()=>{
      setWalletBusy(true);
      try{
        await request('/wallet/verify-proof',{method:'POST',body:JSON.stringify({
          address:tonWallet.account.address, network:tonWallet.account.chain,
          public_key:tonWallet.account.publicKey||null,
          wallet_state_init:tonWallet.account.walletStateInit,
          proof:item.proof
        })});
        if(!cancelled){setWalletVerified(true);showNotice('TON wallet ownership verified.');await refresh();}
      }catch(e){if(!cancelled){setWalletVerified(false);showNotice(e.message);}}
      finally{if(!cancelled)setWalletBusy(false);}
    })();
    return()=>{cancelled=true;};
  },[tonWallet,request,refresh,tonConnectUI]);

  const connectWallet=async()=>{
    if(walletBusy)return;
    try{
      setWalletBusy(true);
      if(tonWallet){await tonConnectUI.disconnect();}
      const challenge=await request('/wallet/proof-payload',{method:'POST',body:JSON.stringify({})});
      await tonConnectUI.setConnectRequestParameters({state:'ready',value:{tonProof:challenge.payload}});
      await tonConnectUI.openModal();
    }catch(e){showNotice(e.message||'Could not start TON wallet connection.');}
    finally{setWalletBusy(false);}
  };

  const verifyPendingPayment=async(intentId)=>{
    setPaymentBusy(true);
    try{
      for(let i=0;i<25;i++){
        const d=await request('/payments/verify',{method:'POST',body:JSON.stringify({payment_intent_id:intentId})});
        if(d.status==='verified'){setPendingPayment(null);showNotice('Payment verified. Your mining rig is now active.');await refresh();return;}
        await new Promise(resolve=>window.setTimeout(resolve,3000));
      }
      showNotice('Payment is not indexed yet. Use Verify Payment again in a moment.');
    }catch(e){showNotice(e.message);}
    finally{setPaymentBusy(false);}
  };

  const buyRig=async(rig)=>{
    if(!walletVerified)return connectWallet();
    if(paymentBusy)return;
    try{
      setPaymentBusy(true);
      const intent=await request('/payments/rig-intent',{method:'POST',body:JSON.stringify({rig_id:rig.id,quantity:1})});
      setPendingPayment({id:intent.payment.id,rigName:rig.name});
      if(cloudData)await persistCloud({...cloudData,pendingPaymentIntent:{id:intent.payment.id,rigName:rig.name}});
      const comment=beginCell().storeUint(0,32).storeStringTail(intent.memo).endCell().toBoc().toString('base64');
      await tonConnectUI.sendTransaction({validUntil:Math.floor(Date.now()/1000)+1200,messages:[{address:intent.destination_wallet,amount:String(intent.amount_nano),payload:comment}]});
      setPaymentBusy(false);
      await verifyPendingPayment(intent.payment.id);
    }catch(e){showNotice(e.message||'TON transaction was not completed.');setPaymentBusy(false);}
  };

  const loadMore=async(which)=>{
    setSubPage(which);setPage('more');
    if(!initData)return;
    try{
      if(which==='referrals'){setReferrals(cloudData?.referralCache||{referral_code:String(telegramUser?.id||''),referrals:[]});}
      if(which==='tasks'){setTasks(COMMUNITY_TASKS);setUserTasks((cloudData?.completedCommunityTasks||[]).map(id=>({task_id:id,status:'completed'})));}
      if(which==='withdraw'||which==='history'){const d=await request('/history');setHistory(d.history||[]);}
      if(which==='admin-contest'){if(!isAdmin)throw new Error('Admin access required');const d=await request('/admin/contest/submissions');setContestSubmissions(d.submissions||[]);}
    }catch(e){showNotice(e.message);}
  };
  const persistCloud=async next=>{
    const saved=await cloudSet(cloudKey,JSON.stringify(next));
    if(!saved)throw new Error('Could not save your account data. Please retry.');
    setCloudData(next);
  };
  const syncCloudBalance=async next=>{await persistCloud(next);return next;};
  const claim=async()=>{
    if(!initData)return showNotice('Open this app inside Telegram first.');
    if(busy||!cloudData)return;
    setBusy(true);
    try{
      const now=Date.now();
      const elapsed=Math.max(0,now-Number(cloudData.lastMiningAt||now));
      const earned=Number(cloudData.unclaimedCarry||0)+(Number(cloudData.lastKnownDailyRate??mining.daily_rate)||0)*elapsed/86400000;
      if(earned<=0)return showNotice('No rewards available to claim yet.');
      let next={...cloudData,balance:Number(cloudData.balance||0)+earned,lastMiningAt:now,lastKnownDailyRate:Number(mining.daily_rate||0),unclaimedCarry:0};
      next=await syncCloudBalance(next);
      setClaimed(v=>v+earned);
      setMining(v=>({...v,unclaimed:0}));
      showNotice(`Claimed ${fmt(earned,6)} HYDRA`);
    }catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const loadDailyStatus=async()=>{
    const d=makeDailyState(cloudData||{},Date.now());setDaily(d);return d;
  };
  const claimCheckin=async()=>{
    if(dailyBusy||!daily?.checkin_available||!cloudData)return;
    setDailyBusy(true);
    try{
      const now=Date.now();
      const streak=Number(daily.checkin_streak||0);
      const day=streak>=7?1:streak+1;
      const reward=CHECKIN_REWARDS[day-1];
      let next={...cloudData,balance:Number(cloudData.balance||0)+reward,checkinStreak:day,lastCheckinAt:new Date(now).toISOString()};
      next=await syncCloudBalance(next);
      setDaily(makeDailyState(next,now));
      showNotice(`Day ${day} check-in complete: +${fmt(reward)} HYDRA`);
    }catch(e){showNotice(e.message);}
    finally{setDailyBusy(false);}
  };
  const spinWheel=async()=>{
    if(dailyBusy||!daily?.spin_available||!cloudData)return;
    setDailyBusy(true);setSpinAnimating(true);setSpinResult(null);setWheelRotation(0);
    try{
      const now=Date.now();
      const reward=Math.floor(Math.random()*6)+1;
      let next={...cloudData,balance:Number(cloudData.balance||0)+reward,lastSpinAt:new Date(now).toISOString()};
      next=await syncCloudBalance(next);
      setDaily(makeDailyState(next,now));
      setSpinResult(reward);setWheelRotation(1800+(330-((reward-1)*60)));
      showNotice(`You won ${fmt(reward)} HYDRA!`);
    }catch(e){showNotice(e.message);}
    finally{window.setTimeout(()=>setSpinAnimating(false),2400);setDailyBusy(false);}
  };
  const claimPromo=async rawCode=>{
    const code=String(rawCode||'').trim().toUpperCase();
    if(!code){showNotice('Enter a promo code.');return false;}
    if(dailyBusy||!cloudData)return false;
    if(!PROMO_CODES.includes(code)){showNotice('Wrong code');return false;}
    const claimedCodes=Array.isArray(cloudData.claimedPromoCodes)?cloudData.claimedPromoCodes:[];
    if(claimedCodes.includes(code)){showNotice('You have already claimed this promo code.');return false;}
    setDailyBusy(true);
    try{
      const next={...cloudData,balance:Number(cloudData.balance||0)+PROMO_REWARD,claimedPromoCodes:[...claimedCodes,code]};
      await syncCloudBalance(next);
      showNotice(`Promo code claimed: +${fmt(PROMO_REWARD)} HYDRA`);
      return true;
    }catch(e){showNotice(e.message);return false;}
    finally{setDailyBusy(false);}
  };
  const completeTask=async task=>{
    if(!cloudData||busy)return;
    if((cloudData.completedCommunityTasks||[]).includes(task.id))return showNotice('You have already claimed this task.');
    setBusy(true);
    try{
      window.open(task.task_url,'_blank','noopener,noreferrer');
      showNotice('Task opened. Reward will be credited in 3 seconds.');
      await new Promise(resolve=>window.setTimeout(resolve,3000));
      const completed=[...(cloudData.completedCommunityTasks||[]),task.id];
      let next={...cloudData,balance:Number(cloudData.balance||0)+Number(task.reward_amount),completedCommunityTasks:completed};
      next=await syncCloudBalance(next);
      setUserTasks(completed.map(id=>({task_id:id,status:'completed'})));
      showNotice(`Task completed. +${fmt(task.reward_amount)} HYDRA`);
    }catch(e){showNotice(e.message);}
    finally{setBusy(false);}
  };
  const submitContest=async e=>{
    e.preventDefault();if(!walletVerified)return connectWallet();if(!postUrl.trim())return showNotice('Enter your public post URL.');
    try{setBusy(true);await request('/contest/submit',{method:'POST',body:JSON.stringify({post_url:postUrl.trim(),contest_type:'regular'})});setPostUrl('');showNotice('Regular contest post submitted for admin review.');}
    catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const submitSpecialContest=async e=>{
    e.preventDefault();if(!walletVerified)return connectWallet();if(!specialPostUrl.trim())return showNotice('Paste your Telegram post link.');
    try{setBusy(true);await request('/contest/submit',{method:'POST',body:JSON.stringify({post_url:specialPostUrl.trim(),contest_type:'special'})});setSpecialPostUrl('');showNotice('Special task post submitted for admin review.');}
    catch(e){showNotice(e.message);}finally{setBusy(false);}
  };
  const submitWithdrawal=async e=>{
    e.preventDefault();
    if(!walletVerified)return connectWallet();
    const amount=Number(withdrawAmount);
    if(!Number.isFinite(amount)||amount<100)return showNotice('Minimum withdrawal is 100 HYDRA.');
    const hasPremiumRig=(cloudData?.ownedRigs||[]).some(r=>r.name!=='Free Miner'&&Number(r.price_ton||0)>0);
    if(!hasPremiumRig)return showNotice('Unlock at least one premium rig before requesting a withdrawal. Free Miner does not count.');
    if(amount>Number(cloudData?.balance||0))return showNotice('Insufficient HYDRA balance.');
    try{
      setBusy(true);
      const result=await request('/withdrawals',{method:'POST',body:JSON.stringify({amount})});
      const withdrawalId=result.withdrawal?.id;
      const next={...cloudData,balance:Math.max(0,Number(cloudData.balance||0)-amount),withdrawalDebitIds:[...(cloudData.withdrawalDebitIds||[]),withdrawalId].filter(Boolean)};
      await persistCloud(next);
      setWithdrawAmount('');
      const h=await request('/history');setHistory(h.history||[]);
      showNotice('Withdrawal request submitted.');
    }catch(e){showNotice(e.message);}
    finally{setBusy(false);}
  };
  const reviewContest=async(submission,approved)=>{const action=approved?'approve':'reject';if(!window.confirm(`${action[0].toUpperCase()+action.slice(1)} this contest post${approved?' and credit '+fmt(submission.reward_amount)+' HYDRA':''}?`))return;try{setBusy(true);await request(`/admin/contest/${submission.id}/review`,{method:'POST',body:JSON.stringify({approved,note:''})});const d=await request('/admin/contest/submissions');setContestSubmissions(d.submissions||[]);showNotice(approved?"Contest approved. The reward will be added to the user's CloudStorage on their next app open.":'Contest submission rejected.');}catch(e){showNotice(e.message);}finally{setBusy(false);}};

  const copyReferral=async()=>{
    const code=referrals?.referral_code || String(telegramUser?.id||'');
    if(!code)return showNotice('Referral code is not available yet.');
    const link=`https://t.me/${import.meta.env.VITE_TELEGRAM_BOT_USERNAME || 'hydra_mine_bot'}?start=${code}`;
    try{await navigator.clipboard.writeText(link);showNotice('Referral link copied.');}catch{showNotice(link);}
  };
  const openPage=id=>{setPage(id);setSubPage('');};
  const totalRigs=(me?.rigs||[]).length;
  const userName=telegramUser?.first_name || me?.first_name || 'Miner';
  const title=page==='home'?'Mine. Earn. Grow.':page==='rigs'?'Mining rigs':page==='daily'?'Daily rewards':page==='about'?'About HYDRA':page==='contest'?'Promotion contest':subPage==='tasks'?'Community tasks':subPage==='referrals'?'Referral program':subPage==='withdraw'?'Withdraw HYDRA':subPage==='history'?'Account history':subPage==='admin-contest'?'Contest review':'HYDRA';

  return <div className="app-shell">
    {loading&&<div className="hydra-splash"><div className="splash-brand"><span className="splash-mark"><Zap size={35} fill="currentColor"/></span><b>HYDRA</b><small>MINING PROTOCOL</small></div><div className="splash-loader"><i/></div><p>{['Loading your balance…','Loading mining rigs…','Loading community tasks…','Loading referral code…','Preparing your HYDRA account…'][loadingMessage]}</p><span className="splash-sub">SECURELY CONNECTING TO TON</span></div>}
    <div className="ambient ambient-one"/><div className="ambient ambient-two"/>
    <header className="topbar"><button className="brand" onClick={()=>openPage('home')}><span className="brand-mark"><Zap size={19} fill="currentColor"/></span><span><b>HYDRA</b><small>MINING PROTOCOL</small></span></button><div className="top-actions"><span className="network-pill"><i/> TON NETWORK</span><button className="wallet-btn" onClick={walletVerified?()=>tonConnectUI.disconnect():connectWallet} disabled={walletBusy}><Wallet size={16}/><span>{walletBusy?'Verifying…':walletVerified?(tonWallet?.account?.address?`${tonWallet.account.address.slice(0,6)}…${tonWallet.account.address.slice(-5)}`:'Wallet verified'):tonWallet?'Verify wallet':'Connect wallet'}</span></button></div></header>
    <main className="main-wrap">
      <div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> MINING ECOSYSTEM</div><h1>{title}</h1><p>{page==='home'?'Your live mining operation.':page==='rigs'?'Browse available production rigs.':page==='contest'?'Submit a public post for admin review.':'Manage your HYDRA account.'}</p></div><div className="user-chip"><div className="avatar">{userName.slice(0,1).toUpperCase()}</div><span><b>{userName}</b><small>{initData?'Telegram account':'Not signed in'}</small></span><ChevronRight size={15}/></div></div>
      {!loading&&apiError&&<div className="notice-card"><ShieldCheck size={17}/><div><b>Telegram sign-in required / API error</b><p>{apiError}</p></div></div>}
      {page==='home'&&<>
        <section className="hero-card"><div className="hero-top"><span className="section-tag"><Activity size={13}/> MINING OVERVIEW</span><span className="status"><i/> LIVE DATA</span></div><div className="balance-label">TOTAL HYDRA BALANCE</div><div className="balance">{fmt(cloudData?.balance,4)} <span>HYDRA</span></div><div className="balance-foot"><span className="positive"><ArrowUpRight size={14}/> {fmt(mining.daily_rate,4)} HYDRA/day</span><span>Account balance</span></div><div className="hero-divider"/><div className="hero-stats"><div><small>MINING SPEED</small><b>{fmt(mining.daily_rate,2)} <em>HYDRA/day</em></b></div><div><small>ACTIVE RIGS</small><b>{totalRigs} <em>units</em></b></div><div><small>UNCLAIMED</small><b>{fmt(mining.unclaimed,6)} <em>HYDRA</em></b></div></div><div className="claim-area"><div><small>AVAILABLE TO CLAIM</small><b>{fmt(mining.unclaimed,6)} <span>HYDRA</span></b></div><button className="claim-btn" onClick={claim} disabled={busy}><Zap size={16} fill="currentColor"/> {busy?'WAIT…':'CLAIM'}</button></div><div className="progress-track"><i style={{width:'100%'}}/></div><div className="progress-caption"><span>Mining accrues continuously</span><span>No expiry</span></div></section>
        <div className="section-heading"><div><span className="eyebrow">YOUR OPERATION</span><h2>Mining dashboard</h2></div><button className="text-link" onClick={()=>openPage('rigs')}>View rigs <ArrowUpRight size={15}/></button></div>
        <div className="metric-grid"><Metric icon={Pickaxe} label="Mining power" value={fmt(mining.daily_rate,2)} unit="HYDRA / DAY" color="green"/><Metric icon={Layers3} label="Owned rigs" value={totalRigs} unit="TOTAL UNITS" color="cyan"/><Metric icon={Coins} label="Claimed this session" value={fmt(claimed,4)} unit="HYDRA" color="gold"/></div>
        <div className="action-grid"><button className="action-card" onClick={()=>openPage('rigs')}><span className="action-icon green"><Cpu/></span><b>View mining rigs</b><small>Browse available production</small><ChevronRight/></button><button className="action-card" onClick={()=>openPage('contest')}><span className="action-icon gold"><Trophy/></span><b>Promotion contest</b><small>Special: 7 · Regular: 12.5 HYDRA</small><ChevronRight/></button></div>
        <div className="notice-card"><Sparkles size={17}/><div><b>Mining never sleeps</b><p>Rewards accumulate every second and remain available until claimed.</p></div></div>
      </>}
      {page==='rigs'&&<><section className="rig-summary"><div><small>COMBINED MINING SPEED</small><b>{fmt(mining.daily_rate,2)} <span>HYDRA/day</span></b><p>{totalRigs} active rig units</p></div><div className="summary-orb"><Cpu size={28}/></div></section><div className="section-heading"><div><span className="eyebrow">BUILD YOUR POWER</span><h2>Available mining rigs</h2></div><span className="small-muted">{rigs.length} RIG CLASSES</span></div><div className="rig-list">{rigs.map(r=>{const [color,mark,tier]=styles[r.name]||['green',r.name?.[0]||'R','RIG'];const owned=(me?.rigs||[]).filter(x=>Number(x.rig_id)===Number(r.id)).length;const isFree=r.name==='Free Miner';return <div className="rig-card" key={r.id}><RigGlyph rig={{color,mark}}/><div className="rig-info"><div className="rig-name-row"><h3>{r.name}</h3><span className={`tier ${color}`}>{tier}</span></div><div className="rig-spec"><span><small>PRICE</small><b>{r.price_ton} TON</b></span><span><small>PRODUCTION</small><b className="green-text">{r.mining_rate} HYDRA/day</b></span></div><div className="owned">Owned: <b>{owned}</b></div></div>{isFree?(owned>0?<span className="buy-btn rig-owned"><CheckCircle2 size={15}/> Active</span>:<span className="buy-btn">Assigning…</span>):<button className="buy-btn" disabled={paymentBusy} onClick={()=>buyRig(r)}><Wallet size={15}/>{walletVerified?'Buy rig':'Connect wallet'}</button>}</div>})}</div>{pendingPayment&&<div className="notice-card payment-pending"><ClockIcon size={17}/><div><b>{pendingPayment.rigName} payment pending</b><p>We are checking TON mainnet for your exact payment and memo.</p><button className="text-link" disabled={paymentBusy} onClick={()=>verifyPendingPayment(pendingPayment.id)}>{paymentBusy?'Checking…':'Verify payment now'}</button></div></div>}</>}
      {page==='daily'&&<DailyPage daily={daily} now={clockNow} busy={dailyBusy} spinAnimating={spinAnimating} spinResult={spinResult} wheelRotation={wheelRotation} onCheckin={claimCheckin} onSpin={spinWheel} onPromoClaim={claimPromo}/>}
      {page==='about'&&<AboutPage/>}
      {page==='contest'&&<>
        <section className="contest-hero"><div className="contest-icon"><Trophy size={27}/></div><span className="section-tag">SPECIAL COMMUNITY TASK</span><h2>Promote HYDRA.<br/><span>Earn 7 HYDRA.</span></h2><p>Publish a post about the HYDRA mining project in the required Telegram group, then submit the link to your published post.</p><div className="reward-chip"><Gift size={16}/><b>7 HYDRA</b><span>per approved post</span></div></section>
        <section className="form-card"><div className="form-title"><div><span className="eyebrow">SPECIAL TASK</span><h3>Post in the required group</h3></div><span className="daily-pill"><Clock3 size={13}/> Every 24 hours</span></div><a className="primary-btn full" href="https://t.me/Promoter0007" target="_blank" rel="noreferrer" style={{textDecoration:'none',justifyContent:'center'}}>Open Telegram group <ArrowUpRight size={16}/></a><form onSubmit={submitSpecialContest} style={{marginTop:16}}><label htmlFor="specialPostUrl">TELEGRAM POST LINK</label><input id="specialPostUrl" value={specialPostUrl} onChange={e=>setSpecialPostUrl(e.target.value)} placeholder="https://t.me/Promoter0007/123" type="url" required/><button className="primary-btn full" disabled={busy}>{busy?'Submitting…':'Submit Special task'} <ArrowUpRight size={16}/></button></form><p className="fine-print">Only a published post link from @Promoter0007 is accepted. A verified TON wallet is required. Submissions are reviewed by an administrator.</p></section>
        <div className="section-heading"><div><span className="eyebrow">REGULAR CONTEST</span><h2>Community promotion</h2></div></div>
        <section className="form-card"><div className="form-title"><div><span className="eyebrow">REGULAR TASK</span><h3>Share HYDRA anywhere</h3></div><span className="daily-pill"><Clock3 size={13}/> 1 per day</span></div><p className="fine-print">Publish a public post about the HYDRA mining bot and submit its URL for admin review.</p><div className="reward-chip"><Gift size={16}/><b>12.5 HYDRA</b><span>per approved post</span></div><form onSubmit={submitContest} style={{marginTop:16}}><label htmlFor="postUrl">PUBLIC POST URL</label><input id="postUrl" value={postUrl} onChange={e=>setPostUrl(e.target.value)} placeholder="https://..." type="url" required/><button className="primary-btn full" disabled={busy}>{busy?'Submitting…':'Submit regular contest'} <ArrowUpRight size={16}/></button></form><p className="fine-print">A verified TON wallet is required. Submissions remain pending until approved by team.</p></section>
      </>}
      {page==='more'&&<MorePage subPage={subPage} onNavigate={loadMore} onCopy={copyReferral} referrals={referrals} tasks={tasks} userTasks={userTasks} showNotice={showNotice} onCompleteTask={completeTask} isAdmin={isAdmin} contestSubmissions={contestSubmissions} onReviewContest={reviewContest} busy={busy} walletVerified={walletVerified} balance={cloudData?.balance||0} history={history} withdrawAmount={withdrawAmount} setWithdrawAmount={setWithdrawAmount} onSubmitWithdrawal={submitWithdrawal}/> }
    </main>
    <nav className="bottom-nav">{nav.map(item=>{const Icon=item.icon;return <button key={item.id} className={page===item.id?'active':''} onClick={()=>openPage(item.id)}><Icon size={19}/><span>{item.label}</span></button>})}</nav>
    {notice&&<div className="toast"><Check size={16}/>{notice}</div>}
    <div className="demo-banner"><ShieldCheck size={13}/> TON MAINNET · {walletVerified?'WALLET VERIFIED':'CONNECT WALLET TO PURCHASE RIGS'}</div>
  </div>;
}
function remainingLabel(target,now){if(!target)return 'Available now';const ms=Math.max(0,new Date(target).getTime()-now);if(!ms)return 'Available now';const h=Math.floor(ms/3600000),m=Math.floor((ms%3600000)/60000),s=Math.floor((ms%60000)/1000);return `${h}h ${m}m ${s}s`;}
function DailyPage({daily,now,busy,spinAnimating,spinResult,wheelRotation,onCheckin,onSpin,onPromoClaim}){
  const [promoCode,setPromoCode]=useState('');
  const submitPromo=async()=>{const claimed=await onPromoClaim(promoCode);if(claimed)setPromoCode('');};
  const rawStreak=Number(daily?.checkin_streak||0);
  const streak=(daily?.checkin_available&&rawStreak>=7)?0:rawStreak;
  const nextDay=daily?.checkin_available?(streak>=7?1:streak+1):(streak||1);
  const rewards=[1,1.5,2,2.5,3,3.5,4];
  return <>
    <style>{`
.promo-card{position:relative;overflow:hidden;padding:20px 17px 18px;border:1px solid rgba(74,222,128,.25);border-radius:18px;background:radial-gradient(ellipse at 8% 0%,rgba(34,197,94,.15),transparent 52%),linear-gradient(155deg,#071b12,#06110c 62%,#091b12);box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 14px 34px rgba(0,0,0,.2);margin-bottom:22px}.promo-card-top{display:flex;align-items:center;gap:12px}.promo-icon{width:44px;height:44px;flex:0 0 44px;border-radius:13px;display:grid;place-items:center;color:#bbf7d0;background:rgba(22,163,74,.2);border:1px solid rgba(74,222,128,.25)}.promo-card h3{margin:4px 0 0;color:#f0fdf4;font-size:17px;font-weight:850}.promo-card>p{margin:14px 0 16px;color:#a7c6b2;font-size:13px;line-height:1.55}.promo-group-btn{display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;margin-bottom:18px}.promo-label{display:block;margin:0 0 8px;color:#a7c6b2;font-size:10px;font-weight:850;letter-spacing:1.15px}.promo-input{width:100%;height:48px;padding:0 14px;margin-bottom:11px;border-radius:12px;border:1px solid rgba(134,239,172,.22);outline:none;background:rgba(1,12,7,.72);color:#f0fdf4;font-size:15px;font-weight:800;letter-spacing:1.3px;text-transform:uppercase}.promo-input:focus{border-color:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.1)}.promo-input::placeholder{color:#668674;font-weight:500;letter-spacing:0;text-transform:none}.promo-card button:disabled{opacity:.48;cursor:not-allowed}
.spin-card{position:relative;overflow:hidden;text-align:center;padding:26px 18px 22px;background:radial-gradient(ellipse at 50% 18%,rgba(22,163,74,.16),transparent 55%),linear-gradient(155deg,#071b12,#06110c 58%,#091b12);border:1px solid rgba(74,222,128,.24);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 18px 42px rgba(0,0,0,.24)}
.spin-card:before{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,transparent 0 18px,rgba(74,222,128,.018) 19px 20px);pointer-events:none}.spin-card>*{position:relative;z-index:1}
.wheel-stage{position:relative;width:min(78vw,310px);max-width:100%;aspect-ratio:1;margin:12px auto 24px;display:grid;place-items:center;filter:drop-shadow(0 16px 18px rgba(0,0,0,.42))}
.wheel-stage:before{content:"";position:absolute;inset:-9px;border-radius:50%;background:linear-gradient(145deg,#d1fae5,#15803d 18%,#052e16 42%,#4ade80 68%,#064e3b);box-shadow:0 0 0 2px rgba(187,247,208,.32),0 0 24px rgba(34,197,94,.24),inset 0 2px 5px rgba(255,255,255,.4)}.wheel-stage:after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px solid rgba(220,252,231,.72);pointer-events:none}
.spin-pointer{position:absolute;z-index:5;top:-15px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:14px solid transparent;border-right:14px solid transparent;border-top:31px solid #dcfce7;filter:drop-shadow(0 3px 3px rgba(0,0,0,.65))}.spin-pointer:after{content:"";position:absolute;left:-5px;top:-30px;width:10px;height:10px;border-radius:50%;background:#f0fdf4;box-shadow:0 0 12px #4ade80}
.spin-wheel{position:relative;width:100%;height:100%;border-radius:50%;overflow:hidden;border:5px solid #0b2819;background:conic-gradient(from -30deg,#16a34a 0deg 60deg,#0b3b24 60deg 120deg,#22c55e 120deg 180deg,#064e3b 180deg 240deg,#15803d 240deg 300deg,#14532d 300deg 360deg);box-shadow:inset 0 0 0 2px rgba(220,252,231,.24),inset 0 0 28px rgba(0,0,0,.35);transition:transform 2.4s cubic-bezier(.12,.78,.12,1)}.spin-wheel:before{content:"";position:absolute;inset:0;border-radius:50%;background:repeating-conic-gradient(from -30deg,rgba(220,252,231,.7) 0deg 1deg,transparent 1deg 60deg);pointer-events:none}
.wheel-labels{position:absolute;inset:0}.wheel-labels span{position:absolute;left:50%;top:50%;width:36px;height:36px;margin:-18px;border-radius:50%;display:grid;place-items:center;color:#f0fdf4;font-size:18px;font-weight:900;text-shadow:0 2px 5px rgba(0,0,0,.55);background:rgba(2,24,13,.25);border:1px solid rgba(220,252,231,.28);box-shadow:0 2px 8px rgba(0,0,0,.18)}
.wheel-labels span:nth-child(1){transform:translate(0,-94px)}.wheel-labels span:nth-child(2){transform:translate(81px,-47px)}.wheel-labels span:nth-child(3){transform:translate(81px,47px)}.wheel-labels span:nth-child(4){transform:translate(0,94px)}.wheel-labels span:nth-child(5){transform:translate(-81px,47px)}.wheel-labels span:nth-child(6){transform:translate(-81px,-47px)}
.wheel-center{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:29%;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 25%,#bbf7d0,#22c55e 23%,#064e3b 72%,#022c22);border:4px solid #d1fae5;color:#f0fdf4;font-size:clamp(10px,3vw,14px);font-weight:1000;letter-spacing:1px;text-shadow:0 2px 4px #052e16;box-shadow:0 0 0 4px rgba(4,46,25,.85),0 0 20px rgba(74,222,128,.55),inset 0 2px 5px rgba(255,255,255,.38)}
.spin-win{margin:14px auto;padding:13px 16px;border:1px solid rgba(74,222,128,.45);border-radius:14px;background:linear-gradient(110deg,rgba(20,83,45,.65),rgba(22,163,74,.2));color:#bbf7d0;animation:hydraWinPop .35s ease-out}.spin-win b{display:block;margin-top:4px;color:#4ade80;font-size:22px;text-shadow:0 0 16px rgba(74,222,128,.28)}@keyframes hydraWinPop{from{opacity:0;transform:translateY(7px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
@media(max-width:360px){.wheel-labels span:nth-child(1){transform:translate(0,-78px)}.wheel-labels span:nth-child(2){transform:translate(68px,-39px)}.wheel-labels span:nth-child(3){transform:translate(68px,39px)}.wheel-labels span:nth-child(4){transform:translate(0,78px)}.wheel-labels span:nth-child(5){transform:translate(-68px,39px)}.wheel-labels span:nth-child(6){transform:translate(-68px,-39px)}}
`}</style>
    <section className="daily-hero"><div className="daily-hero-icon"><CalendarCheck size={23}/></div><span className="eyebrow">DAILY REWARDS</span><h2>Come back. Check in. Earn.</h2><p>Claim one reward every 24 hours and build your 7-day streak.</p><div className="daily-streak"><b>{streak}</b><span>DAY STREAK</span></div></section>
    <div className="section-heading"><div><span className="eyebrow">SPECIAL OFFER</span><h2>Promo code</h2></div><span className="small-muted">+3.5 HYDRA EACH</span></div>
    <section className="promo-card">
      <div className="promo-card-top"><div className="promo-icon"><Gift size={21}/></div><div><span className="eyebrow">COMMUNITY PROMOTION</span><h3>Check the group for promo code.</h3></div></div>
      <p>Visit our Telegram group to find an active promo code. Each valid code can be claimed once per account.</p>
      <a className="primary-btn full promo-group-btn" href={PROMO_GROUP_URL} target="_blank" rel="noreferrer"><ExternalLink size={16}/> OPEN TELEGRAM GROUP</a>
      <label className="promo-label" htmlFor="hydra-promo-code">ENTER PROMO CODE</label>
      <input id="hydra-promo-code" className="promo-input" type="text" value={promoCode} onChange={e=>setPromoCode(e.target.value.toUpperCase())} placeholder="Enter your code" autoComplete="off" spellCheck="false" maxLength={32}/>
      <button className="primary-btn full" disabled={busy||!promoCode.trim()} onClick={submitPromo}>{busy?'PLEASE WAIT':'CLAIM PROMO REWARD'} <Gift size={16}/></button>
    </section>
    <div className="section-heading"><div><span className="eyebrow">7-DAY CHECK-IN</span><h2>Your daily reward path</h2></div><span className="small-muted">24H COOLDOWN</span></div>
    <div className="checkin-grid">{rewards.map((reward,i)=>{const day=i+1,done=streak>=day;const active=daily?.checkin_available&&day===nextDay;return <div key={day} className={`checkin-day ${done?'done':''} ${active?'current':''}`}><small>DAY {day}</small><b>{reward}</b><span>HYDRA</span>{done?<CheckCircle2 size={15}/>:active?<span className="day-ready">READY</span>:<span className="day-lock">LOCKED</span>}</div>;})}</div>
    <section className="daily-action-card"><div><span className="eyebrow">NEXT CHECK-IN</span><h3>{daily?.checkin_available?`Day ${nextDay} is ready`:'Your next reward unlocks in'}</h3><p>{daily?.checkin_available?`Claim ${rewards[nextDay-1]} HYDRA now.`:remainingLabel(daily?.checkin_next_at,now)}</p></div><button className="primary-btn" disabled={busy||!daily?.checkin_available} onClick={onCheckin}>{busy?'PLEASE WAIT':daily?.checkin_available?'CHECK IN':'LOCKED'} <CalendarCheck size={15}/></button></section>
    <div className="section-heading"><div><span className="eyebrow">LUCKY REWARD</span><h2>Daily free spin</h2></div><span className="small-muted">ONCE EVERY 24H</span></div>
    <section className="spin-card"><div className="wheel-stage"><div className="spin-pointer"/><div className={`spin-wheel ${spinAnimating?'spinning':''}`} style={{transform:`rotate(${wheelRotation}deg)`}}><div className="wheel-labels"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span></div><div className="wheel-center">HYDRA</div></div></div><p>.</p>{spinResult!==null&&<div className="spin-win">YOU WON <b>{fmt(spinResult)} HYDRA</b></div>}<button className="primary-btn full" disabled={busy||!daily?.spin_available} onClick={onSpin}>{busy?'SPINNING…':daily?.spin_available?'SPIN FOR FREE':'NEXT SPIN IN '+remainingLabel(daily?.spin_next_at,now)} <RotateCw size={15}/></button></section>
    <p className="fine-print">Check-in and spin state is stored. Check-in streaks restart after a missed 48-hour window; spin cooldowns are tracked independently.</p>
  </>;
}
function AboutPage(){return <>
  <section className="about-hero"><img src="/hydra-token-logo.webp" alt="HYDRA token logo"/><span className="eyebrow">THE HYDRA ECOSYSTEM</span><h2>HYDRA Miner</h2><p className="about-ticker">$HYDRA</p><p>HYDRA is a TON-based Jetton token powering the HYDRA Miner ecosystem.</p></section>
  <section className="about-card"><span className="eyebrow">TECHNICAL DETAILS</span><div className="about-row"><span>Blockchain</span><b>TON</b></div><div className="about-row"><span>Token Standard</span><b>Jetton</b></div><div className="about-row"><span>Algorithm</span><b>Proof-of-Liquidity (PoL)</b></div><div className="about-row"><span>Total Supply</span><b>10,000,000 $HYDRA</b></div></section>
  <section className="about-card"><span className="eyebrow">JETTON SMART CONTRACT</span><code className="about-contract">EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_</code><button className="copy-contract" onClick={()=>navigator.clipboard?.writeText('EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_')}>Copy contract address</button></section>
  <section className="about-card"><span className="eyebrow">PROJECT LINKS</span><a className="about-link" href="https://tonhydra.com" target="_blank" rel="noreferrer">Project Website <ExternalLink size={14}/></a><a className="about-link" href="https://tonviewer.com/EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_" target="_blank" rel="noreferrer">View on Tonviewer <ExternalLink size={14}/></a><a className="about-link" href="https://ton.app" target="_blank" rel="noreferrer">TON.app <ExternalLink size={14}/></a></section>
</>;}

function RigGlyph({rig}){return <div className={`rig-glyph ${rig.color}`}><span>{rig.mark}</span><i/><b/></div>}
function Metric({icon:Icon,label,value,unit,color}){return <div className="metric-card"><span className={`metric-icon ${color}`}><Icon size={17}/></span><small>{label}</small><b>{value}</b><em>{unit}</em></div>}
function MorePage({subPage,onNavigate,onCopy,referrals,tasks,userTasks,showNotice,onCompleteTask,isAdmin,contestSubmissions,onReviewContest,busy,walletVerified,balance,history,withdrawAmount,setWithdrawAmount,onSubmitWithdrawal}){
  if(subPage==='tasks')return <><div className="section-heading"><div><span className="eyebrow">EARN MORE</span><h2>Community tasks</h2></div></div>
    {tasks.map(t=>{const completed=userTasks.some(x=>x.task_id===t.id&&x.status==='completed');return <div className="task-card task-card-expanded" key={t.id}><div className="task-icon"><ListChecks/></div><div className="task-copy"><b>{t.title}</b><small>{t.description}</small><span>+{fmt(t.reward_amount)} HYDRA</span><a className="task-url" href={t.task_url} target="_blank" rel="noreferrer">Open community link <ExternalLink size={11}/></a></div>{completed?<span className="task-status done"><CheckCircle2 size={13}/> Completed</span>:<button disabled={busy} onClick={()=>onCompleteTask(t)}>Join & Claim</button>}</div>})}
    <p className="fine-print">Task completion and rewards are stored. Membership is not independently verified.</p><button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='admin-contest')return <><div className="section-heading"><div><span className="eyebrow">ADMIN CONTROL</span><h2>Contest review</h2></div><span className="small-muted">{contestSubmissions.length} PENDING</span></div>
    <p className="fine-print">Review public post links submitted by miners. Approved rewards are applied to the user's balance when they next open the app.</p>
    {contestSubmissions.length===0&&<div className="notice-card"><Trophy size={17}/><div><b>No pending contest posts</b><p>New user submissions will appear here for review.</p></div></div>}
    {contestSubmissions.map(x=>{const u=x.user||{};const displayName=[u.first_name,u.last_name].filter(Boolean).join(' ')|| (u.telegram_username?`@${u.telegram_username}`:`User ${u.telegram_id||x.user_id}`);return <div className="task-card task-card-expanded contest-review-card" key={x.id}><div className="task-copy"><b>{displayName}</b><small>{u.telegram_username?`@${u.telegram_username} · `:''}Submitted: {x.submission_date||'Date unavailable'}</small><span>{x.contest_type==='special'?'SPECIAL':'REGULAR'} · Reward: {fmt(x.reward_amount)} HYDRA · PENDING</span><a className="task-url" href={x.post_url} target="_blank" rel="noreferrer">Open submitted post <ExternalLink size={11}/></a><small>Submission ID: {x.id}</small></div><button disabled={busy} onClick={()=>onReviewContest(x,true)}><CheckCircle2 size={13}/> Approve</button><button className="danger-task-btn" disabled={busy} onClick={()=>onReviewContest(x,false)}><XCircle size={13}/> Reject</button></div>})}
    <button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='referrals')return <><section className="ref-card"><span className="eyebrow">INVITE FRIENDS</span><h2>Grow the HYDRA network</h2><p>Share your personal HYDRA invite link with friends.</p><div className="ref-reward"><b>INVITE LINK</b><small>PERSONAL TELEGRAM LINK</small></div><div className="purchase-line"><span>Your referral code</span><b>{referrals?.referral_code||'Loading…'}</b></div><button className="primary-btn full" onClick={onCopy}><Copy size={16}/> Copy referral link</button></section><div className="notice-card"><Users size={17}/><div><b>Invite link ready</b><p>Referral tracking and cross-user rewards are not active in this CloudStorage-only configuration.</p></div></div><button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='withdraw')return <><section className="form-card"><span className="eyebrow">PAYOUT REQUEST</span><h2>Withdraw HYDRA</h2><div className="withdraw-min"><small>AVAILABLE BALANCE</small><b>{fmt(balance,4)} HYDRA</b></div><div className="withdraw-min"><small>MINIMUM WITHDRAWAL</small><b>100 HYDRA</b></div><p className="fine-print">Minimum: 100 HYDRA. You must unlock at least one premium rig;  Fee: 0 HYDRA. A verified TON wallet is required.</p><form onSubmit={onSubmitWithdrawal}><label htmlFor="withdrawAmount">AMOUNT (HYDRA)</label><input id="withdrawAmount" type="number" min="100" step="0.00000001" value={withdrawAmount} onChange={e=>setWithdrawAmount(e.target.value)} placeholder="Enter amount" required/><button className="primary-btn full" disabled={busy}>{busy?'Submitting…':walletVerified?'Request withdrawal':'Verify wallet first'} <ArrowDownToLine size={16}/></button></form></section><button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  if(subPage==='history')return <><div className="section-heading"><div><span className="eyebrow">ACCOUNT ACTIVITY</span><h2>History</h2></div></div>{history.length===0?<div className="notice-card"><Clock3 size={17}/><div><b>No account activity yet</b><p>Rig purchases, withdrawals and contest submissions will appear here.</p></div></div>:history.map(item=><div className="history-row" key={`${item.type}-${item.id}`}><div><b>{item.title}</b><small>{item.type.toUpperCase()} · {item.created_at?new Date(item.created_at).toLocaleString():''}</small>{item.post_url&&<a className="task-url" href={item.post_url} target="_blank" rel="noreferrer">View submitted post <ExternalLink size={11}/></a>}</div><div className="history-meta"><b>{fmt(item.amount,6)} {item.unit}</b><span className={`task-status ${item.status==='success'?'done':item.status==='rejected'?'rejected':'pending'}`}>{item.status==='success'?'Success':item.status==='rejected'?'Rejected':'Pending'}</span></div></div>)}<button className="back-link" onClick={()=>onNavigate('')}>← Back</button></>;
  return <div className="more-menu"><button onClick={()=>onNavigate('referrals')}><span className="menu-icon"><Users/></span><span><b>Referrals</b><small>Share your personal invite link</small></span><ChevronRight/></button><button onClick={()=>onNavigate('tasks')}><span className="menu-icon"><ListChecks/></span><span><b>Community tasks</b><small>Earn HYDRA rewards for community actions</small></span><ChevronRight/></button>{isAdmin&&<button onClick={()=>onNavigate('admin-contest')}><span className="menu-icon"><Trophy/></span><span><b>Contest review</b><small>Review post links · approve or reject rewards</small></span><ChevronRight/></button>}<button onClick={()=>onNavigate('withdraw')}><span className="menu-icon"><ArrowDownToLine/></span><span><b>Withdrawals</b><small>100 HYDRA minimum · premium rig required</small></span><ChevronRight/></button><button onClick={()=>onNavigate('history')}><span className="menu-icon"><Clock3/></span><span><b>Account history</b><small>Purchases · withdrawals · contest</small></span><ChevronRight/></button><button onClick={()=>showNotice('Contact your HYDRA administrator for support.')}><span className="menu-icon"><CircleHelp/></span><span><b>Help & support</b><small>Get assistance with HYDRA</small></span><ChevronRight/></button><div className="contract-box"><small>HYDRA TOKEN CONTRACT</small><code>EQD4P32U10snNoIavoq6cYPTQR82ewAjO20epigrWRAup54_</code></div></div>;
}
export default App;
