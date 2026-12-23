# BloodLink

**From one life to another.** A website that helps patients' families find blood donors quickly.

A family posts a blood request and sees matching donors in the same city. They call or WhatsApp them directly, then mark each unit as received until the request is complete.

**Live website:** https://bloodlink-production-634becfd.up.railway.app

## Features

- Blood requests with group, units, hospital, city and date
- Matching donors by blood group, city, age and rest time
- Call and WhatsApp buttons, and donors choose whether to share their number
- "Blood received" fills a blood bag, and "I donated today" starts the donor's rest time
- Dashboard, alerts, search, filters and a "Can I donate?" checker
- Works on phones, tablets and laptops

## Built with

HTML, CSS and JavaScript (no framework), Node.js, Express and MySQL. Deployed on Railway from GitHub.

## Demo accounts

Password for all: `demo1234`. The given details are made up for demo only.

| Who | Phone |
| --- | --- |
| Donor (Sara, O-) | 03000000001 |
| Requester (Kashif) | 03000000103 |

## Security

Passwords are hashed with bcrypt, and every action is checked on the server. Phone numbers are shown only to people with a matching request. Inputs are checked and database queries use placeholders.
