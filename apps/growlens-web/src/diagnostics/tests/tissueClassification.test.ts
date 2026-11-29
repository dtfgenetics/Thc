import {it,expect} from 'vitest';
import {resolveTissue} from '../vision/tissueClassification';
it('abstains from image-only labels',()=>expect(resolveTissue([{tissue:'leaf',source:'image-inference'}])).toEqual({tissue:null,status:'unknown',inferred:['leaf']}));
it('preserves user label separately from image candidates',()=>expect(resolveTissue([{tissue:'stem',source:'user'},{tissue:'leaf',source:'image-inference'}])).toEqual({tissue:'stem',status:'user-reported',inferred:['leaf']}));
it('abstains when user labels conflict',()=>expect(resolveTissue([{tissue:'leaf',source:'user'},{tissue:'root',source:'user'}]).status).toBe('conflicting'));
