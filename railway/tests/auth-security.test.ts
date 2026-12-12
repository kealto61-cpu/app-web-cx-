import {expect,test} from 'bun:test';
import {PIN_ALGORITHM,hashPin,verifyPin,legacyPin,newTotpSecret,sealSecret,openSecret,totpStep,totpAt,newCode,challengeHash,validChallenge,generateRecoveryCodes,consumeSecond,sendSecurityCode} from '../auth-security';
const pepper='isolated-auth-test-pepper-with-no-real-secrets';
test('Argon2id migrates valid legacy credentials without reusing salt and rejects other PINs or pepper',async()=>{
 const user={'ALGORITMO PIN':'RAILWAY_V2','SALT PIN':'fictitious-salt','HASH PIN':legacyPin('DemoPin84','fictitious-salt',pepper)};
 expect(await verifyPin(user,'DemoPin84',pepper)).toBe(true);
 expect(await verifyPin(user,'DemoPin85',pepper)).toBe(false);
 const hash=await hashPin('DemoPin84',pepper);
 expect(hash.startsWith('$argon2id$')).toBe(true);
 expect(hash).not.toEqual(await hashPin('DemoPin84',pepper));
 expect(await verifyPin({'ALGORITMO PIN':PIN_ALGORITHM,'HASH PIN':hash},'DemoPin84',pepper)).toBe(true);
 expect(await verifyPin({'ALGORITMO PIN':PIN_ALGORITHM,'HASH PIN':hash},'DemoPin84',pepper+'other')).toBe(false);
});
test('TOTP follows RFC6238, encrypts by user, and only consumes a step or backup code once',()=>{
 const example='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
 expect(totpAt(example,1)).toBe('287082');
 expect(totpStep(example,'287082',59000)).toBe(1);
 expect(totpStep(example,'287082',59000,1)).toBeNull();
 const uid='TEST-1',secret=newTotpSecret(),box=sealSecret(secret,pepper,uid);
 expect(openSecret(box,pepper,uid)).toBe(secret);
 expect(()=>openSecret(box,pepper,'TEST-2')).toThrow();
 const recovery=generateRecoveryCodes(pepper,uid);
 const user={'MFA SECRET':box,'MFA BACKUP':recovery.hashes};
 expect(consumeSecond(user,recovery.codes[0],pepper,uid)).toBe(true);
 expect(consumeSecond(user,recovery.codes[0],pepper,uid)).toBe(false);
});
test('email challenges are scoped, expire and stop on session version change',async()=>{
 const c=newCode(), challenge={exp:200,version:'1',hash:challengeHash(c,pepper,'A','verify')};
 expect(validChallenge(challenge,c,pepper,'A','verify','1',199)).toBe(true);
 expect(validChallenge(challenge,c,pepper,'A','verify','1',200)).toBe(false);
 expect(validChallenge(challenge,c,pepper,'A','verify','2',199)).toBe(false);
 expect(validChallenge(challenge,c,pepper,'A','reset','1',199)).toBe(false);
 expect(validChallenge(challenge,c,pepper,'B','verify','1',199)).toBe(false);
 expect(await sendSecurityCode({},'demo@example.invalid','verify',c)).toBe(false);
});
