// Vercel serverless function. The key never leaves the server.
let discoveredId;
const expectedPhone = '6476861988';
const phoneDigits = v => String(v || '').replace(/\D/g,'').slice(-10);
async function requestGoogle(url, key, fields, options = {}) {
  const response = await fetch(url,{...options,headers:{'X-Goog-Api-Key':key,'X-Goog-FieldMask':fields,...options.headers},signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error('Google Places returned HTTP '+response.status);
  return response.json();
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET') {res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed'});}
  const key=process.env.GOOGLE_PLACES_API_KEY;
  if(!key) return res.status(503).json({error:'Review feed not configured'});
  try {
    let id=process.env.GOOGLE_PLACE_ID || discoveredId;
    if(!id) {
      // Search by name only (Google finds nothing when the phone number is in the query), then pick the result with the business phone.
      const search=await requestGoogle('https://places.googleapis.com/v1/places:searchText',key,'places.id,places.nationalPhoneNumber',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({textQuery:'LOTUS SCAPE LTD',regionCode:'CA',languageCode:'en',pageSize:10,includePureServiceAreaBusinesses:true})});
      id=(search.places||[]).find(p=>phoneDigits(p.nationalPhoneNumber)===expectedPhone)?.id;
      if(!id) return res.status(404).json({error:'Business not found'});
    }
    const place=await requestGoogle('https://places.googleapis.com/v1/places/'+encodeURIComponent(id)+'?languageCode=en',key,'id,displayName,nationalPhoneNumber,rating,userRatingCount,googleMapsUri,reviews');
    if(phoneDigits(place.nationalPhoneNumber)!==expectedPhone || !/lotus\s*scape/i.test(place.displayName?.text||'')) return res.status(409).json({error:'Listing identity could not be confirmed'});
    discoveredId=id; // Place IDs may be retained; review content is not cached.
    const reviews=(place.reviews||[]).map(r=>({text:r.originalText?.text||r.text?.text||'',rating:r.rating,author:r.authorAttribution?.displayName,authorUri:r.authorAttribution?.uri,photoUri:r.authorAttribution?.photoUri,date:r.relativePublishTimeDescription,reviewUri:r.googleMapsUri}));
    return res.status(200).json({rating:place.rating,count:place.userRatingCount,mapsUri:place.googleMapsUri,reviews});
  } catch(error) { console.error('Review request failed:',error.message);return res.status(502).json({error:'Google review feed unavailable'}); }
}
