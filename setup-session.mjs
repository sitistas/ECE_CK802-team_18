import session from 'express-session'

//Το κλειδί δεν μπαίνει ποτέ στον κώδικα. Στο Render ορίζεται στα Environment Variables.
//Τοπικά: φτιάξτε αρχείο '.env' (αγνοείται από το git) με SESSION_SECRET=ένα_μεγάλο_τυχαίο_αλφαριθμητικό
//και ξεκινήστε με: node --env-file=.env server.mjs
if (!process.env.SESSION_SECRET) {
    throw new Error('Λείπει η μεταβλητή περιβάλλοντος SESSION_SECRET. Ορίστε την πριν ξεκινήσετε την εφαρμογή.');
}

export let Session =
    //Ενεργοποίηση της συνεδρίας. 
    session({
        name: 'book-session',
        secret: process.env.SESSION_SECRET, // κλειδί για την υπογραφή του cookie
        resave: false, // https://www.npmjs.com/package/express-session#user-content-resave
        saveUninitialized: false, // https://www.npmjs.com/package/express-session#user-content-saveuninitialized
        cookie: {
            maxAge: 1000 * 60 * 60, // 1 ώρα
            sameSite: true,
            // secure: true //Το cookie θα σταλεί μόνο μέσω https. Σε απλό http δε θα λειτουργήσει
        }
    })

export default Session;
