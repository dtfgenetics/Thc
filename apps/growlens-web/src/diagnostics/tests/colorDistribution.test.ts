import {it,expect} from 'vitest';
import {measureColorDistribution} from '../vision/colorDistribution';
it('measures black and white exposure extremes',()=>{
 const r=measureColorDistribution(new Uint8ClampedArray([0,0,0,255,255,255,255,255]),2,1);
 expect(r.samples).toBe(2);expect(r.channelMeans).toEqual([127.5,127.5,127.5]);expect(r.luminanceStdDev).toBeCloseTo(127.5);expect(r.darkFraction).toBe(0.5);expect(r.brightFraction).toBe(0.5);
 expect(r.histograms[0][255]).toBe(1);
});
it('excludes masked and transparent samples',()=>{
 const r=measureColorDistribution(new Uint8ClampedArray([0,255,0,255,255,0,0,255,0,0,255,0]),3,1,new Uint8Array([1,0,1]));
 expect(r.samples).toBe(1);expect(r.channelMeans).toEqual([0,255,0]);
});
it('returns missing measurements for empty foreground',()=>{
 expect(measureColorDistribution(new Uint8ClampedArray(4),1,1).meanLuminance).toBeNull();
 expect(()=>measureColorDistribution(new Uint8ClampedArray(4),1,1,new Uint8Array([2]))).toThrow();
});
