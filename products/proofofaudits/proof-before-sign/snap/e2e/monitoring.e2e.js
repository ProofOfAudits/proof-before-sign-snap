// @metamask/snaps-jest simulated wallet against the MONITORING CANDIDATE build. Driven only by
// backend/scripts/prove-monitoring-e2e.ts, which serves the real wallet-alert API over local HTTPS (throwaway
// self-signed cert via NODE_EXTRA_CA_CERTS) on embedded PostgreSQL after a real anvil proxy upgrade, and passes
// the test capability/watches in POA_MONITORING_E2E. PIPELINE acceptance only: not an installed-MetaMask
// delivery test (that stays BLOCKED-ON-OWNER). Skipped when the driver did not start it.
const {installSnap}=require('@metamask/snaps-jest');
jest.setTimeout(120000);
const env=process.env.POA_MONITORING_E2E?JSON.parse(process.env.POA_MONITORING_E2E):null;
const run=env?describe:describe.skip;
const counts=async()=>(await fetch(env.origin+'/__counts')).json();
const settings=(over={})=>({schemaVersion:'poa.settings.v1',checks:'ON',alerts:'ON',pausedAll:false,...over});
const monitoring=()=>({schemaVersion:'poa.wallet-monitoring.v1',enabled:true,capability:env.capability,cursor:'0',watches:env.watches,delivered:[],history:[],lastPollAt:0});
const text=ui=>JSON.stringify(ui.content);
run('monitoring candidate: scheduled poll to in-app notification and home history',()=>{
  test('alerts OFF and pause-all make zero monitoring requests on the cron',async()=>{
    const before=await counts();
    for(const [state,status] of [[settings({alerts:'OFF'}),'ALERTS_OFF'],[settings({pausedAll:true}),'PAUSED']]){
      const {onCronjob}=await installSnap({options:{state:{settings:state,monitoring:monitoring()}}});
      const response=await onCronjob({method:'poa_pollAlerts'});
      expect(response.response).toEqual({result:{notified:0,status}});
      expect(response.notifications).toEqual([]);
    }
    expect(await counts()).toEqual(before);
  });
  test('alerts ON: onCronjob polls v2 notices, sends one snap_notify, acknowledges and shows history',async()=>{
    const {onCronjob,onHomePage}=await installSnap({options:{state:{settings:settings(),monitoring:monitoring()}}});
    const before=await counts();
    const response=await onCronjob({method:'poa_pollAlerts'});
    expect(response.response.result.notified).toBe(env.expectedAlerts);
    expect(response.notifications).toHaveLength(1);
    const notice=response.notifications[0];
    expect(notice.type).toBe('inApp');
    expect(notice.message).toContain('POA observed '+env.expectedAlerts+' code, routing or control changes');
    expect(notice.message).toContain('A released review baseline no longer matches at least one changed contract.');
    const after=await counts();
    expect(after.alerts-before.alerts).toBe(1);
    expect(after.alertsV2-before.alertsV2).toBe(1);
    expect(after.ack-before.ack).toBe(env.expectedAlerts);
    expect(after.watch-before.watch).toBe(0);
    const home=await onHomePage();const screen=text(home.getInterface());
    expect(screen).toContain('Change history · page 1 of 1');
    expect(screen).toContain('IMPLEMENTATION CHANGED');
    for(const w of env.watches)expect(screen).toContain('watched '+w.address);
    expect(screen).toContain('A released review baseline covered the changed contract');
    expect(screen).toContain('only while MetaMask is open and unlocked');
    // A second cron within the client rate limit makes no request and repeats no notification.
    const again=await onCronjob({method:'poa_pollAlerts'});
    expect(again.response.result).toEqual({notified:0,rateLimited:true});
    expect(again.notifications).toEqual([]);
    expect((await counts()).alerts).toBe(after.alerts);
  });
});
