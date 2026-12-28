import express from "express";
import exphbs from "express-handlebars"; // default import
const { engine } = exphbs;               // extract manually
import sql from './db.heroku-pg.js'
import { convertDate } from "./date.mjs";
import Session from './setup-session.mjs'
const app = express()
import multer from 'multer'
import bcrypt from 'bcrypt'
let db = await import('./database-checks.mjs')
import greekUtils from 'greek-utils';

const multer1 = multer();

//Έλεγχοι δικαιωμάτων. Μπαίνουν πριν από κάθε άλλο χειριστή, ώστε ένα μη εξουσιοδοτημένο αίτημα να σταματά εδώ
const requireLogin = (req, res, next) => {
    if (!req.session.loggedUserId) {
        return res.redirect('/login');
    }
    next();
};

const requireAdmin = (req, res, next) => {
    if (req.session.loggedUserRole != 'admin') {
        return res.redirect('/');
    }
    next();
};

app.engine('.hbs', engine({ extname: '.hbs', defaultLayout: 'main' }));
app.set('view engine', '.hbs');
app.use(express.static('public/'));
app.use(Session);
app.use(express.urlencoded({ extended: true }));


console.log(process.env.PORT)
// Εκκίνηση του εξυπηρετητή
const PORT = process.env.PORT || 8000
app.listen(PORT, () => {
    console.log(`Συνδεθείτε στη σελίδα: http://localhost:${PORT}`);
});

//Αρχική σελίδα
app.get("/", (req, result) => {
    sql.query(`SELECT * FROM book ORDER BY sales DESC LIMIT 10`, (err, res) => {
        if (err) {
            console.log(err.message);
        }
        else {
            req.session.returnTo = req.originalUrl;
            result.render('index', {
                books: res.rows,
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });
})

//Σελίδα προσθήκης βιβλίου από admin
app.get("/add-book", (req, res) => {
    if (req.session.loggedUserRole == 'admin') {
        res.render("add-book", { layout: "main-admin" });
    }
    else { res.redirect("/") }
})

//Σελίδα διαχείρισης αιτημάτων δημοσίευσης
app.get("/admin", (req, result) => {
    if (req.session.loggedUserRole == 'admin') {
        sql.query(`SELECT * FROM draft JOIN suggests on draft.id=suggests.id JOIN users on users.afm=suggests.afm`, (err, res) => {
            if (err) {
                console.log(err.message);
            }
            else {
                req.session.returnTo = req.originalUrl;
                result.render('admin', {
                    drafts: res.rows,
                    layout: "main-admin"
                });
            }
        });
    }
    else { result.redirect("/") }
})


//Σελίδα με τα best sellers
app.get("/best-sellers", (req, result) => {
    sql.query(`SELECT * FROM book ORDER BY sales DESC LIMIT 10`, (err, res) => {
        if (err) {
            console.log(err.message);
        }
        else {
            req.session.returnTo = req.originalUrl;
            result.render('best-sellers', {
                books: res.rows,
                page_title: 'Best Sellers',
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });
})


//Σελίδα εμφάνισης λεπτομερειών του κάθε βιβλίου
app.get('/book/:title', (req, result) => {
    let details = {};
    sql.query(`SELECT * FROM book JOIN writes on book.isbn=writes.isbn join users on writes.afm=users.afm WHERE title=$1`, [req.params.title], (err, res) => {
        if (err || !res.rows.length) {
            result.redirect('/')
        }
        else {
            details = res.rows[0];
            req.session.returnTo = req.originalUrl;
            result.render('book', {
                title: details.title, pages: details.pages, author: details.name, normal_title: details.normal_title, description: details.description, isbn: details.isbn, price: details.price, category: details.category, release_year: details.release_year, language: details.language, cover: details.cover,
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });

})

//Εμφάνιση βιβλίων μιας κατηγορίας
app.get("/category/:category", (req, result) => {
    sql.query(`SELECT * FROM book WHERE category=$1`, [req.params.category], (err, res) => {
        if (err) {
            result.redirect(req.session.returnTo || '/');
        }
        else {
            req.session.returnTo = req.originalUrl;
            result.render('category', {
                books: res.rows,
                page_title: req.params.category,
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });
})

//Σελίδα αιτήματος για δημοσίευση
app.get('/drafts/:id', (req, result) => {
    if (!req.session.loggedUserId) {
        return result.redirect("/");
    }

    const showDraft = () => {
        req.session.returnTo = req.originalUrl;
        sql.query(`SELECT * FROM draft JOIN suggests on draft.id=suggests.id JOIN users on users.afm=suggests.afm WHERE draft.id=$1`, [req.params.id], (err, res) => {
            if (err || !res.rows.length) {
                result.redirect('/')
            }
            else {
                let details = res.rows[0];
                result.render('drafts', {
                    id: req.params.id, name: details.name, title: details.title, category: details.category, words: details.words, comments: details.comments, adminComments: details.admin_comments, isAccepted: details.is_approved, isReviewed: details.is_reviewed, admin: (req.session.loggedUserRole == 'admin'), analysis: details.analysis, snippet: details.snippet, abstract: details.abstract,
                    layout: req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user"
                });
            }
        });
    }

    if (req.session.loggedUserRole == 'admin') {
        return showDraft();
    }

    //Ένας απλός χρήστης βλέπει μόνο τα δικά του αιτήματα
    db.getAFMFromDraftID(req.params.id, (err, user) => {
        if (err || !user || user.afm != req.session.loggedUserId) {
            return result.redirect("/");
        }
        showDraft();
    })
})

//Σελίδα επεξεργασίας δεδομένων χρήστη από admin
app.get('/editprofile/:afm', (req, result) => {
    req.session.returnTo = req.originalUrl;
    if (req.session.loggedUserRole != 'admin') {
        result.redirect("/");
    }
    else {
        sql.query(`SELECT * FROM users WHERE afm=$1`, [req.params.afm], (err, res) => {
            if (err || !res.rows.length) {
                result.redirect('/')
            }
            else {
                let details = res.rows[0];
                result.render('editprofile', {
                    name: details.name, afm: details.afm, birthdate: details.birthdate, phone: details.phone, address: details.address, city: details.city, email: details.email, message: req.query.message, error: req.query.error,
                    layout: 'main-admin'
                });
            }
        });

    }
})

//Τελευταίες κυκλοφορίες
app.get("/latest", (req, result) => {
    sql.query(`SELECT * FROM book ORDER BY release_year DESC LIMIT 7`, (err, res) => {
        if (err) {
            console.log(err.message);
        }
        else {
            req.session.returnTo = req.originalUrl;
            result.render('latest', {
                books: res.rows,
                page_title: 'Νέες κυκλοφορίες',
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });
})

//Λίστα όλων των χρηστών (για διαχείριση από admin)
app.get("/listallusers", (req, result) => {
    if (req.session.loggedUserRole != 'admin') {
        return result.redirect('/');
    }
    sql.query(`SELECT name,afm FROM users ORDER BY name ASC`, (err, res) => {
        if (err) {
            console.log(err.message);
        }
        else {
            result.render('listallusers', {
                user: res.rows,
                layout: "main-admin"
            });
        }
    })
})

//Σύνδεση
app.get("/login", (req, res) => {
    if (req.session.loggedUserId) {
        return res.redirect('/');
    }
    res.render("login");
})

//Αποσύνδεση
app.get("/logout", (req, res) => {
    req.session.destroy();
    res.redirect("/");
})

//Τα αιτήματά μου για έκδοση
app.get("/mydrafts", (req, result) => {
    if (req.session.loggedUserRole == 'user') {
        sql.query(`SELECT * FROM draft JOIN suggests on draft.id=suggests.id WHERE suggests.afm=$1`, [req.session.loggedUserId], (err, res) => {
            if (err) {
                console.log(err.message);
            }
            else {
                req.session.returnTo = req.originalUrl;
                result.render('mydrafts', {
                    drafts: res.rows,
                    layout: "main-user"
                });
            }
        });
    }
    else { result.redirect("login") }
})

//Προβολή προσωπικών στοιχείων
app.get('/profile', (req, result) => {
    req.session.returnTo = req.originalUrl;
    if (!req.session.loggedUserId) {
        result.redirect("/login");
    }
    else {
        sql.query(`SELECT * FROM users WHERE afm=$1`, [req.session.loggedUserId], (err, res) => {
            if (err || !res.rows.length) {
                result.redirect('/')
            }
            else {
                let details = res.rows[0];
                result.render('profile', {
                    name: details.name, afm: details.afm, birthdate: details.birthdate, phone: details.phone, address: details.address, city: details.city, email: details.email, admin: (req.session.loggedUserRole == 'admin'),
                    layout: req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user"
                });
            }
        });

    }
})

//Σελίδα αίτησης δημοσίευσης έργου από χρήστη
app.get("/publish", (req, res) => {
    req.session.returnTo = req.originalUrl;
    if (!req.session.loggedUserId) {
        res.redirect("/login");
    }
    else {
        res.render("publish", { layout: req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user" });
    }
})

//Ενημέρωση αιτήματος έκδοσης από admin
app.get("/review/:id", (req, result) => {

    if (req.session.loggedUserRole != 'admin') {
        result.redirect("/")
    }
    else {
        let action = req.query.edit;
        if (action == 'approve') {
            sql.query(`UPDATE draft SET is_reviewed=true, is_approved=true, admin_comments=$1 WHERE id=$2`, [req.query.admincomments, req.params.id], (err, res) => {
                if (err) {
                    result.redirect('/');
                }
                else {
                    result.redirect(req.session.returnTo || '/');
                }
            });
        }

        if (action == 'reject') {
            sql.query(`UPDATE draft SET is_reviewed=true, is_approved=false, admin_comments=$1 WHERE id=$2`, [req.query.admincomments, req.params.id], (err, res) => {
                if (err) {
                    result.redirect('/');
                }
                else {
                    result.redirect(req.session.returnTo || '/');
                }
            });
        }

        if (action == 'delete') {
            sql.query(`DELETE FROM suggests WHERE id=$1`, [req.params.id], (err, res) => {
                if (err) {
                    return result.redirect(req.session.returnTo || '/');
                }
                sql.query(`DELETE FROM draft WHERE id=$1`, [req.params.id], (err, res) => {
                    if (err) {
                        result.redirect(req.session.returnTo || '/');
                    }
                    else {
                        result.redirect('/admin');
                    }
                });
            });
        }
    }
})

//Αναζήτηση
app.get('/search', (req, result) => {

    const searchTerm = `%${req.query.term}%`;
    const query = `SELECT * FROM book JOIN writes on book.isbn=writes.isbn join users on writes.afm=users.afm WHERE title like $1
                    OR normal_title like $1
                    OR book.isbn like $1
                    OR category like $1
                    OR language like $1
                    OR name like $1`
    sql.query(query, [searchTerm], (err, res) => {
        if (err) {
            result.redirect(req.session.returnTo || '/');
        }
        else {
            req.session.returnTo = req.originalUrl;
            result.render('results', {
                books: res.rows,
                page_title: 'Αποτελέσματα Αναζήτησης',
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });

})

//Σελίδα εγγραφής
app.get("/signup", (req, res) => {
    if (req.session.loggedUserId) { res.redirect('/') }
    else {
        res.render("signup");
    }
})

//Ο σύνδεσμος εξωφύλλου καταλήγει σε src και href, οπότε δεχόμαστε μόνο https
const isHttpsUrl = (value) => typeof value == 'string' && URL.canParse(value) && new URL(value).protocol == 'https:';

//Προσθήκη βιβλίου από admin
app.post("/add-book", requireAdmin, multer1.none(), (req, result) => {
    const failed = (message) => result.render('add-book', { message, layout: "main-admin" });
    const problem = 'Προέκυψε κάποιο πρόβλημα. Ελέγξτε τα στοιχεία σας και προσπαθήστε ξανά';

    //Το εξώφυλλο είναι προαιρετικό
    let cover = req.body.book?.cover_url || null;
    if (typeof cover == 'string') { cover = cover.trim() || null; }
    if (cover && !isHttpsUrl(cover)) {
        return failed('Ο σύνδεσμος εξωφύλλου πρέπει να ξεκινά με https://');
    }

    let title = (greekUtils.toGreeklish(req.body.normal_title)).toLowerCase();
    title = title.replace(/\s+/g, '-')

    db.getBookByISBN(req.body.isbn, (err, book) => {
        if (err) { return failed(problem); }
        if (book != undefined) { return failed('Υπάρχει ήδη βιβλίο με αυτό το ISBN'); }

        db.getUserByName(req.body.author, (err, user) => {
            if (err) { return failed(problem); }
            if (user == undefined) { return failed('Δεν υπάρχει συγγραφέας με αυτό το όνομα'); }

            const query1 = {
                text: 'INSERT INTO book (title, pages, normal_title, description, isbn, price, category, release_year, language, cover) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
                values: [title, req.body.pages, req.body.normal_title, req.body.description, req.body.isbn, req.body.price, req.body.category, req.body.release_year, req.body.language, cover]
            }

            const query2 = {
                text: 'INSERT INTO writes (isbn, afm) VALUES ($1, $2)',
                values: [req.body.isbn, user.afm]
            }

            sql.query(query1, (err, res) => {
                if (err) { return failed(problem); }
                sql.query(query2, (err, res) => {
                    if (err) { return failed(problem); }
                    result.render('add-book', { success: 'Επιτυχής προσθήκη!', layout: "main-admin" });
                })
            })
        })
    })
})

//Έλεγχος διαπιστευτηρίων
app.post('/auth', (req, result) => {


    db.getUserByEmail(req.body.email, (err, user) => {
        if (user == undefined) {
            result.render('login', { message: 'Δε βρέθηκε χρήστης με αυτό το email' });
        }
        else {
            const match = bcrypt.compare(req.body.password, user.password, (err, match) => {
                if (match) {
                    const returnTo = req.session.returnTo || '/';
                    //Νέο αναγνωριστικό συνεδρίας στη σύνδεση, ώστε να μη συνεχίζει να ισχύει αυτό που υπήρχε πριν
                    req.session.regenerate((err) => {
                        if (err) {
                            return result.render("login", { message: 'Προέκυψε κάποιο πρόβλημα. Προσπαθήστε ξανά' });
                        }
                        req.session.loggedUserId = user.afm;
                        req.session.loggedUserRole = user.is_admin ? "admin" : "user";
                        result.redirect(returnTo);
                    });
                }
                else {
                    result.render("login", { message: 'Ο κωδικός πρόσβασης είναι λάθος' })
                }
            })
        }
    })
})


//Εγγραφή νέου χρήστη
app.post("/register", (req, result) => {
    const failed = (message) => result.render('signup', { message });
    const problem = 'Προέκυψε κάποιο πρόβλημα. Ελέγξτε τα στοιχεία σας και προσπαθήστε ξανά';

    const required = ['name', 'afm', 'dob', 'tel', 'address', 'city', 'email', 'password', 'repeatPassword'];
    if (required.some((field) => !req.body[field])) {
        return failed('Συμπληρώστε όλα τα πεδία');
    }

    if (req.body.password != req.body.repeatPassword) {
        return failed('Οι κωδικοί πρόσβασης δεν ταιριάζουν');
    }

    //Κάθε έλεγχος ξεκινά αφού πετύχει ο προηγούμενος, ώστε η εγγραφή να γίνεται μόνο αν περάσουν όλοι
    db.getUserByEmail(req.body.email, (err, user) => {
        if (err) { return failed(problem); }
        if (user != undefined) { return failed('Υπάρχει ήδη χρήστης με αυτό το email'); }

        db.getUserByAFM(req.body.afm, (err, user) => {
            if (err) { return failed(problem); }
            if (user != undefined) { return failed('Υπάρχει ήδη χρήστης με αυτό το ΑΦΜ'); }

            bcrypt.hash(req.body.password, 10, (err, psswd) => {
                if (err) { return failed(problem); }

                const query = {
                    text: 'INSERT INTO users (afm, email, password, name, birthdate, phone, address, city) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
                    values: [req.body.afm, req.body.email, psswd, req.body.name, req.body.dob, req.body.tel, req.body.address, req.body.city]
                }

                sql.query(query, (err, res) => {
                    if (err) { return failed(problem); }
                    result.render('signup', { success: 'Επιτυχής εγγραφή!' });
                })
            })
        })
    })
})


//Χρειάζεται προσοχή στα κεφαλαία και στα μικρά γράμματα
app.post('/results', (req, result) => {
    //Στο κείμενο του ερωτήματος μπαίνουν μόνο σταθερά ονόματα στηλών και $1, $2... Οι τιμές της φόρμας περνούν χωριστά
    const conditions = [];
    const values = [];
    const addCondition = (column, operator, value) => {
        values.push(value);
        conditions.push(`${column} ${operator} $${values.length}`);
    }

    if (req.body.booktitle) {
        addCondition('title', 'like', `%${req.body.booktitle}%`);
        addCondition('normal_title', 'like', `%${req.body.booktitle}%`);
    }
    if (req.body.bookisbn) { addCondition('book.isbn', 'like', `%${req.body.bookisbn}%`); }
    if (req.body.bookcategory) { addCondition('category', 'like', `%${req.body.bookcategory}%`); }
    if (req.body.bookyear) { addCondition('release_year', '=', req.body.bookyear); }
    if (req.body.bookauthor) { addCondition('name', 'like', `%${req.body.bookauthor}%`); }

    const where = conditions.length ? ` WHERE ${conditions.join(' OR ')}` : '';
    const query = `SELECT * FROM book JOIN writes on book.isbn=writes.isbn join users on writes.afm=users.afm${where}`

    sql.query(query, values, (err, res) => {
        if (err) {
            result.redirect(req.session.returnTo || '/');
        }
        else {
            result.render('results', {
                books: res.rows,
                page_title: 'Αποτελέσματα Αναζήτησης',
                layout: req.session.loggedUserId ? (req.session.loggedUserRole == 'admin' ? "main-admin" : "main-user") : "main"
            });
        }
    });

})

//Αποθήκευση αλλαγών στα προσωπικά στοιχεία ενός χρήστη από admin
app.post("/updateprofile/:afm", requireAdmin, (req, result) => {
    const query = {
        text: `UPDATE users SET name=$1, phone=$2, address=$3, city=$4, email=$5 WHERE afm=$6`,
        values: [req.body.name, req.body.phone, req.body.address, req.body.city, req.body.email, req.params.afm]
    }

    sql.query(query, (err, res) => {
        if (err) {
            result.redirect("/editprofile/" + req.params.afm + "/?error=err");
        }
        else {
            result.redirect("/editprofile/" + req.params.afm + "/?message=success");
        }
    })

})


//Ανέβασμα αιτήματος δημοσίευσης έργου
app.post("/upload", requireLogin, multer1.none(), (req, result) => {
    let todaysDate = new Date();
    todaysDate = convertDate(todaysDate);
    //Ο αριθμός του αιτήματος υπολογίζεται μέσα στο INSERT, ώστε δύο υποβολές να μην πάρουν ποτέ τον ίδιο
    const qry1 = {
        text: `INSERT INTO draft (id, title, category, words, comments, post_date, abstract, analysis, snippet) VALUES ((SELECT COALESCE(MAX(id), -1) + 1 FROM draft), $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        values: [req.body.title, req.body.category, req.body.wordsum, req.body.comments, todaysDate, req.body.abstract, req.body.analysis, req.body.snippet]
    }

    const uploadFailed = () => result.render("publish", { layout: "main-user", message: "Προέκυψε κάποιο πρόβλημα. Ελέγξτε τα στοιχεία σας και προσπαθήστε ξανά" });

    //Η σύνδεση με τον χρήστη γίνεται μόνο αν δημιουργήθηκε το αίτημα, αλλιώς θα μπορούσε να του αποδοθεί ξένο αίτημα με το ίδιο id
    sql.query(qry1, (err, res) => {
        if (err) {
            return uploadFailed();
        }
        const qry2 = {
            text: `INSERT INTO suggests (afm, id) VALUES ($1, $2)`,
            values: [req.session.loggedUserId, res.rows[0].id]
        }
        sql.query(qry2, (err, res) => {
            if (err) {
                return uploadFailed();
            }
            result.render("publish", { layout: "main-user", message: "Το ανέβασμα ολοκληρώθηκε" });
        })
    })
})