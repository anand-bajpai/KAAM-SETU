# KaamSetu mobile customer flow

Phone par 768 px se chhoti screen me mobile flow khulta hai. Capacitor Android app
landscape mode me bhi mobile flow rakhti hai. Desktop home par service ki information milti hai.

## Login aur booking

1. `/welcome` se guest services dekh sakta hai. Booking bhejne ke liye sign-in zaroori hai.
2. `/login` par server se `GET /api/v1/auth/options` check hota hai. SMS configured ho
   to phone par OTP le sakte hain. Password se sign-in aur `/register` se account banane
   ka option bhi hai. Staff ke liye email aur password hain.
   Welcome par **Continue with Google** aur Create Account par **Sign up with Google**
   milta hai. Pehli baar verified Google email se customer account banta hai. Agli baar
   wahi account khulta hai. Booking se aaye hain to service aur city bhi wapas milti hain.
3. `/app/book` se sign-in karne par customer apni booking par wapas aata hai.
   City, service, address aur visit ka samay check karke request bhejein.
   Draft isi tab aur account me rehta hai. Logout par draft clear hota hai.
4. `/app/bookings` aur `/bookings/:bookingId` par progress dekhein. Worker ko request
   accept karne se pehle customer ka poora address aur phone nahi dikhna chahiye.
5. Kaam complete hone aur price set hone par payment karein. Cash ka status worker ke
   collect confirm karne par badalta hai. Razorpay configured ho to online option dikhta hai.
   Confirmation pending ho to pehle payment status dobara check karein.
6. `/app/wallet` me payment history milti hai. Ye stored balance wala wallet nahi hai.

## Local verification

[Setup guide](../../README.md) se API aur frontend chala kar browser me 390 px aur
320 px widths par English aur Hindi dono check karein. Location permission deny karke
manual city bhi try karein. Local SMS ke liye `SMS_PROVIDER=console` test code server
console me likhta hai. Ye mode production me disabled hai.
