import { store } from './store';
store.init().then(async()=>{const vehicles=await store.seedMockData();console.log(`Seed Complete (${store.mode})\nDemo Vehicles`);for(const v of vehicles)console.log(`${v.scenario} ${v.model} (MOCK)\n${v.vin}`);}).catch(e=>{console.error(e);process.exitCode=1;});
